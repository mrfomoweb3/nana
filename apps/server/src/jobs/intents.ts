/**
 * Reconcile `approved` Learn intents from Solana devnet (READY.md §2.3 & §3):
 * checks on-chain signature status, marks confirmed intents `filled` and inserts the
 * corresponding `trades` row (reading exact shares received from token balance deltas),
 * or marks errored/expired intents `failed`. Idempotent and safe to repeat every minute.
 */
import { PublicKey, type SignatureStatus, type TokenBalance } from "@solana/web3.js";
import { swapFee, parsePredictionParams, parsePredictionQuote } from "@nana/core";
import { type MarketAccount } from "@nana/chain";
import { and, auditLog, eq, intents, markets, trades, wallets } from "@nana/db";
import type { Deps } from "../deps.js";

export type ReconcileResult = { id: string; status: "filled" | "failed" | "waiting"; txSig?: string; note?: string };

const MISSING_GRACE_MS = 2 * 60_000;
const UNSEEN_FAIL_MS = 5 * 60_000;

export type ChainOutcome =
  | { state: "filled" }
  | { state: "failed"; error: string }
  | { state: "waiting" };

/** Pure helper: decide whether an approved intent's tx is confirmed, failed, expired, or still in flight. */
export function classifyChainStatus(a: {
  status: Pick<SignatureStatus, "err" | "confirmationStatus"> | null;
  blockHeight: number | null;
  builtValidHeight: number | null;
  ageMs: number;
}): ChainOutcome {
  if (a.status) {
    if (a.status.err) return { state: "failed", error: JSON.stringify(a.status.err).slice(0, 200) };
    if (a.status.confirmationStatus === "confirmed" || a.status.confirmationStatus === "finalized") {
      return { state: "filled" };
    }
    return { state: "waiting" };
  }
  if (a.blockHeight !== null && a.builtValidHeight !== null && a.blockHeight > a.builtValidHeight) {
    return { state: "failed", error: "TX_EXPIRED" };
  }
  if (a.ageMs >= UNSEEN_FAIL_MS) {
    return { state: "failed", error: "TX_NOT_FOUND" };
  }
  return { state: "waiting" };
}

function tokenSum(balances: readonly TokenBalance[] | null | undefined, owner: string, mint: string): bigint {
  let total = 0n;
  for (const b of balances ?? []) {
    if (b.owner === owner && b.mint === mint && /^\d+$/.test(b.uiTokenAmount.amount)) {
      total += BigInt(b.uiTokenAmount.amount);
    }
  }
  return total;
}

/**
 * Pure helper: extract exact `usdcIn` and `sharesOut` from a confirmed swap transaction's
 * pre/post token balances for `buyerPubkey`, falling back to intent params/quote if unavailable.
 */
export function extractSwapFill(a: {
  preTokenBalances?: readonly TokenBalance[] | null;
  postTokenBalances?: readonly TokenBalance[] | null;
  buyerPubkey: string | null;
  outMint: string | null;
  usdcMint: string;
  fallbackAmountIn: bigint;
  fallbackSharesOut: bigint;
  fallbackPrice: number;
}): { usdcIn: bigint; sharesOut: bigint; fee: bigint; price: string } {
  let sharesOut = a.fallbackSharesOut;
  let usdcIn = a.fallbackAmountIn;

  if (a.buyerPubkey && a.outMint) {
    const outDelta = tokenSum(a.postTokenBalances, a.buyerPubkey, a.outMint) - tokenSum(a.preTokenBalances, a.buyerPubkey, a.outMint);
    if (outDelta > 0n) sharesOut = outDelta;
  }
  if (a.buyerPubkey) {
    const inDelta = tokenSum(a.preTokenBalances, a.buyerPubkey, a.usdcMint) - tokenSum(a.postTokenBalances, a.buyerPubkey, a.usdcMint);
    if (inDelta > 0n) usdcIn = inDelta;
  }

  const fee = swapFee(usdcIn);
  const price = sharesOut > 0n ? String(Number(usdcIn) / Number(sharesOut)) : String(a.fallbackPrice);
  return { usdcIn, sharesOut, fee, price };
}

async function markFailed(d: Deps, intentId: string, userId: string, error: string, txSig: string | null): Promise<void> {
  const [updated] = await d.db
    .update(intents)
    .set({ status: "failed", error, updatedAt: d.now() })
    .where(and(eq(intents.id, intentId), eq(intents.status, "approved")))
    .returning({ id: intents.id });
  if (updated) {
    await d.db.insert(auditLog).values({ actorUserId: userId, action: "intent.failed", target: intentId, data: { error, txSig } });
  }
}

/** Keeper job: finalize `approved` devnet Learn prediction intents from Solana chain state. */
export async function reconcileApprovedLearnIntents(d: Deps): Promise<ReconcileResult[]> {
  const approved = await d.db
    .select()
    .from(intents)
    .where(and(eq(intents.network, "devnet"), eq(intents.kind, "prediction_buy"), eq(intents.status, "approved")));
  if (!approved.length) return [];

  const out: ReconcileResult[] = [];
  let cachedBlockHeight: number | null | undefined;
  const getBlockHeight = async (): Promise<number | null> => {
    if (cachedBlockHeight !== undefined) return cachedBlockHeight;
    try {
      cachedBlockHeight = await d.conn.devnet.getBlockHeight("confirmed");
    } catch {
      cachedBlockHeight = null;
    }
    return cachedBlockHeight;
  };

  for (const row of approved) {
    try {
      const p = parsePredictionParams(row.params);
      const q = parsePredictionQuote(row.quote);
      if (!p || !q) {
        await markFailed(d, row.id, row.userId, "BAD_PARAMS", row.txSig);
        out.push({ id: row.id, status: "failed", note: "bad intent payload" });
        continue;
      }

      const ageMs = Math.max(0, d.now().getTime() - row.updatedAt.getTime());
      let txSig = row.txSig;
      if (!txSig) {
        // Leave freshly-approved practice-wallet intents alone while `confirmLearnIntent` finishes.
        if (ageMs < MISSING_GRACE_MS) {
          out.push({ id: row.id, status: "waiting", note: "in flight" });
          continue;
        }
        const seen = await d.conn.devnet.getSignaturesForAddress(new PublicKey(row.reference), { limit: 1 });
        txSig = seen[0]?.signature ?? null;
        if (!txSig) {
          if (d.now().getTime() > row.expiresAt.getTime() + MISSING_GRACE_MS) {
            await markFailed(d, row.id, row.userId, "TX_MISSING", null);
            out.push({ id: row.id, status: "failed", note: "no transaction found" });
          } else {
            out.push({ id: row.id, status: "waiting", note: "no signature yet" });
          }
          continue;
        }
      }

      const { value } = await d.conn.devnet.getSignatureStatuses([txSig], { searchTransactionHistory: true });
      const status = value[0] ?? null;
      const blockHeight = !status && row.builtValidHeight !== null ? await getBlockHeight() : null;
      const decision = classifyChainStatus({ status, blockHeight, builtValidHeight: row.builtValidHeight, ageMs });

      if (decision.state === "waiting") {
        out.push({ id: row.id, status: "waiting", txSig });
        continue;
      }
      if (decision.state === "failed") {
        await markFailed(d, row.id, row.userId, decision.error, txSig);
        out.push({ id: row.id, status: "failed", txSig, note: decision.error });
        continue;
      }

      // Confirmed on chain: read exact fill from transaction metadata before inserting the trade.
      const tx = await d.conn.devnet.getTransaction(txSig, { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
      if (!tx) {
        out.push({ id: row.id, status: "waiting", txSig, note: "awaiting tx details" });
        continue;
      }
      if (tx.meta?.err) {
        const err = JSON.stringify(tx.meta.err).slice(0, 200);
        await markFailed(d, row.id, row.userId, err, txSig);
        out.push({ id: row.id, status: "failed", txSig, note: err });
        continue;
      }

      const [m] = await d.db.select({ marketPda: markets.marketPda }).from(markets).where(eq(markets.id, p.marketId)).limit(1);
      let outMint: string | null = null;
      let usdcMint = d.usdcMint.devnet;
      if (m) {
        try {
          const account = (await d.pm.devnet.program.account.market.fetch(new PublicKey(m.marketPda))) as MarketAccount;
          outMint = (p.side === "yes" ? account.yesMint : account.noMint).toBase58();
          usdcMint = account.collateralMint.toBase58();
        } catch (err) {
          d.log.warn({ intent: row.id, err: String(err).slice(0, 200) }, "reconcile: market fetch failed, using quote fallback");
        }
      }

      const fill = extractSwapFill({
        preTokenBalances: tx.meta?.preTokenBalances,
        postTokenBalances: tx.meta?.postTokenBalances,
        buyerPubkey: row.builtFor,
        outMint,
        usdcMint,
        fallbackAmountIn: p.amountIn,
        fallbackSharesOut: q.expectedOut,
        fallbackPrice: q.avgPrice,
      });

      await d.db
        .insert(trades)
        .values({
          userId: row.userId,
          mode: "learn",
          marketId: p.marketId,
          intentId: row.id,
          side: p.side,
          kind: "buy",
          usdcIn: fill.usdcIn,
          sharesOut: fill.sharesOut,
          fee: fill.fee,
          price: fill.price,
          txSig,
        })
        .onConflictDoNothing({ target: trades.txSig });

      if (row.builtFor) {
        await d.db
          .insert(wallets)
          .values({ userId: row.userId, network: "devnet", pubkey: row.builtFor, kind: "linked" })
          .onConflictDoNothing();
      }

      const [filled] = await d.db
        .update(intents)
        .set({ status: "filled", txSig, updatedAt: d.now() })
        .where(and(eq(intents.id, row.id), eq(intents.status, "approved")))
        .returning({ id: intents.id });
      if (filled) {
        await d.db.insert(auditLog).values({
          actorUserId: row.userId,
          action: "intent.filled",
          target: row.id,
          data: { txSig, usdcIn: fill.usdcIn.toString(), sharesOut: fill.sharesOut.toString() },
        });
      }
      out.push({ id: row.id, status: "filled", txSig });
    } catch (err) {
      d.log.error({ intent: row.id, err: String(err).slice(0, 300) }, "reconcile intent failed");
      out.push({ id: row.id, status: "waiting", note: String(err).slice(0, 200) });
    }
  }

  return out;
}
