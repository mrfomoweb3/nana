/**
 * Learn trade links (PRD M3): the chat makes a link, the person confirms on /t/:id. The AI never places a trade.
 *
 * create_trade_link → createLearnIntent: checks limits, quotes exactly (simulation), stores the intent with the
 *   quote and the lowest acceptable shares. Expires after 10 minutes or when trading stops (5 min before close).
 * /t/:id loads → requoteIntent: a fresh simulated quote, so the page shows today's numbers, not the chat's.
 * Confirm → confirmLearnIntent: re-quotes again; if the person would now get >2% fewer shares than the numbers
 *   they saw, nothing is placed and the page shows the new numbers for a second confirm. Otherwise the intent is
 *   claimed atomically (pending → approved, so a double click can't trade twice), the trade is placed from the
 *   person's Nana practice wallet, and the intent is marked filled with the transaction.
 *
 * Capability: the intent id (random UUID v4) + 10-minute expiry, the same model as a Solana Pay link. It can only
 * ever do the one trade the person asked for in chat, with demo money.
 */
import { Keypair } from "@solana/web3.js";
import { LIMITS } from "@nana/config";
import { applySlippage, checkSpend, encodePredictionParams, encodePredictionQuote, idemKey, INTENT_TTL_MS, parsePredictionParams, parsePredictionQuote, payable } from "@nana/core";
import { and, eq, intents } from "@nana/db";
import { money, shares, web } from "@nana/copy";
import type { Deps } from "../deps.js";
import { loadIntent, settleExpiry } from "./intents.js";
import { LearnError, openPositionCount, placeLearnBuy, quoteLearnBuy, spentToday } from "./learn.js";
import { fetchLive, getMarketRow } from "./markets.js";

/** Most the shares can drop between the numbers shown and the trade before we ask again (PRD §9). */
const MOVE_BPS = 200n;

export const tradeLinkUrl = (d: Deps, id: string) => `${d.env.WEB_URL.replace(/\/$/, "")}/t/${id}`;

export async function createLearnIntent(d: Deps, userId: string, marketId: string, side: "yes" | "no", amountIn: bigint) {
  const check = checkSpend({ mode: "learn", kind: "prediction", amount: amountIn, spentToday: await spentToday(d, userId), openPositions: await openPositionCount(d, userId), pendingIntents: 0, dailyCap: LIMITS.learn.daily });
  if (!check.ok) throw new LearnError(check.code, check.vars);

  const q = await quoteLearnBuy(d, userId, marketId, side, amountIn);
  const m = (await getMarketRow(d, marketId))!;
  const live = (await fetchLive(d, "devnet", [m.marketPda])).get(m.marketPda);
  const poolPrice = live ? (side === "yes" ? live.yesPrice : 1 - live.yesPrice) : q.avgPrice;
  // A share pays 1 if right; paying 1 or more per share can never win anything.
  if (!(q.avgPrice > 0 && q.avgPrice < 1) || !(poolPrice > 0 && poolPrice < 1)) throw new LearnError("INSUFFICIENT_LIQUIDITY");

  const now = d.now();
  const params = encodePredictionParams({ marketId, side, amountIn });
  const expiresAt = new Date(Math.min(now.getTime() + INTENT_TTL_MS, m.closesAt.getTime() - LIMITS.tradeCutoffMs));
  const key = idemKey(userId, params, now);
  const [row] = await d.db
    .insert(intents)
    .values({
      userId,
      kind: "prediction_buy",
      network: "devnet",
      params,
      quote: encodePredictionQuote({ fee: q.fee, expectedOut: q.sharesOut, avgPrice: q.avgPrice, poolPrice }),
      minOutput: applySlippage(q.sharesOut, d.env.LEARN_SLIPPAGE_BPS),
      reference: Keypair.generate().publicKey.toBase58(),
      idemKey: key,
      expiresAt,
    })
    .onConflictDoNothing({ target: intents.idemKey })
    .returning();
  // Same ask in the same minute (a retried tool call) → the same link, not a second one.
  const intent = row ?? (await d.db.select().from(intents).where(eq(intents.idemKey, key)).limit(1))[0]!;
  return { id: intent.id, url: tradeLinkUrl(d, intent.id), expiresAt: intent.expiresAt, quote: q, market: m };
}

export type PageQuote = { sharesOut: string; rows: { label: string; value: string; strong?: boolean }[] };

export function quoteRows(amountIn: bigint, fee: bigint, sharesOut: bigint): PageQuote["rows"] {
  const r = web.approve.rows;
  return [
    { label: r.youPay, value: money(amountIn, "learn"), strong: true },
    { label: r.fee, value: money(fee, "learn") },
    { label: r.mostLose, value: money(amountIn, "learn"), strong: true },
    { label: r.getIfRight, value: `${money((sharesOut / 10_000n) * 10_000n, "learn")} (${shares(sharesOut)})` },
  ];
}

/** `ownerId` (in-chat card): the intent must belong to the signed-in person, or it looks like it doesn't exist. */
async function pendingLearn(d: Deps, id: string, ownerId?: string) {
  const loaded = await loadIntent(d, id);
  if (!loaded || loaded.kind !== "prediction_buy" || loaded.network !== "devnet") throw new LearnError("NOT_FOUND");
  if (ownerId !== undefined && loaded.userId !== ownerId) throw new LearnError("NOT_FOUND");
  const row = await settleExpiry(d, loaded);
  const gate = payable(row.status, row.expiresAt, d.now());
  if (!gate.ok) throw new LearnError(gate.code);
  const p = parsePredictionParams(row.params);
  const q = parsePredictionQuote(row.quote);
  if (!p || !q) throw new LearnError("INTERNAL");
  return { row, p, q };
}

/** Fresh numbers for the page (on load and before confirming). */
export async function requoteIntent(d: Deps, id: string, ownerId?: string): Promise<PageQuote & { moved: boolean }> {
  const { row, p, q } = await pendingLearn(d, id, ownerId);
  const fresh = await quoteLearnBuy(d, row.userId, p.marketId, p.side, p.amountIn);
  return { sharesOut: fresh.sharesOut.toString(), rows: quoteRows(p.amountIn, fresh.fee, fresh.sharesOut), moved: fresh.sharesOut * 10_000n < q.expectedOut * (10_000n - MOVE_BPS) };
}

export type ConfirmResult =
  | { ok: true; sig: string; explorer: string; sharesText: string }
  | { ok: false; code: "PRICE_MOVED"; quote: PageQuote };

/** `seenShares` = the "you get if right" shares the page showed when the person pressed confirm (micro-units). */
export async function confirmLearnIntent(d: Deps, id: string, seenShares: bigint | null, ownerId?: string): Promise<ConfirmResult> {
  const { row, p, q } = await pendingLearn(d, id, ownerId);
  const fresh = await quoteLearnBuy(d, row.userId, p.marketId, p.side, p.amountIn);
  const baseline = seenShares ?? q.expectedOut;
  if (fresh.sharesOut * 10_000n < baseline * (10_000n - MOVE_BPS)) {
    return { ok: false, code: "PRICE_MOVED", quote: { sharesOut: fresh.sharesOut.toString(), rows: quoteRows(p.amountIn, fresh.fee, fresh.sharesOut) } };
  }
  // Claim the intent first: only one confirm can ever trade.
  const [claimed] = await d.db
    .update(intents)
    .set({ status: "approved", updatedAt: d.now() })
    .where(and(eq(intents.id, row.id), eq(intents.status, "pending")))
    .returning({ id: intents.id });
  if (!claimed) throw new LearnError("INTENT_USED");
  try {
    const t = await placeLearnBuy(d, row.userId, p.marketId, p.side, p.amountIn, row.id);
    await d.db.update(intents).set({ status: "filled", txSig: t.sig, updatedAt: d.now() }).where(eq(intents.id, row.id));
    return { ok: true, sig: t.sig, explorer: `https://solscan.io/tx/${t.sig}?cluster=devnet`, sharesText: shares(t.sharesOut) };
  } catch (err) {
    // Not retried on the same link: a send that timed out may still land, and a second try could trade twice.
    const code = err instanceof LearnError ? err.code : "INTERNAL";
    await d.db.update(intents).set({ status: "failed", error: code, updatedAt: d.now() }).where(eq(intents.id, row.id));
    throw err instanceof LearnError ? err : new LearnError("INTERNAL");
  }
}
