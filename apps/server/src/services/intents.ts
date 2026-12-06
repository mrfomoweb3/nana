/**
 * Intents for the approval page and Solana Pay (§7.3, §7.6, §11, §13).
 * Everything the page or wallet shows is built here from the STORED intent + our market row.
 */
import { PublicKey } from "@solana/web3.js";
import { LIMITS } from "@nana/config";
import { and, auditLog, eq, intents, markets, wallets } from "@nana/db";
import { buildAndSimulateSwap, buyDirection, solscanTxUrl, type MarketAccount } from "@nana/chain";
import { payable, parsePredictionParams, parsePredictionQuote, type IntentStatus } from "@nana/core";
import { codeFromPmAmmError, errorText, money, payMessage, shares, utcShort, web, type ErrorCode, type Mode } from "@nana/copy";
import type { Deps, Network } from "../deps.js";

export type IntentRow = typeof intents.$inferSelect;
type MarketRow = typeof markets.$inferSelect;

export const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SIG = /^[1-9A-HJ-NP-Za-km-z]{64,88}$/;

/** What the approval page renders. Every string is final copy; the page adds nothing. */
export type IntentSummary = {
  id: string;
  /** Page state, after expiry and chain checks. */
  state: "pending" | "waiting" | "done" | "failed" | "expired" | "cancelled";
  mode: Mode;
  network: Network;
  side: "yes" | "no";
  title: string;
  question: string;
  yesMeans: string;
  noMeans: string;
  rows: { label: string; value: string; strong?: boolean }[];
  message: string;
  expiresAt: string;
  closesAt: string;
  txSig: string | null;
  explorerUrl: string | null;
};

const cluster = (n: Network) => (n === "mainnet" ? "mainnet-beta" : "devnet");
const modeOf = (n: Network): Mode => (n === "mainnet" ? "real" : "learn");

export async function loadIntent(d: Deps, id: string): Promise<IntentRow | null> {
  if (!UUID_V4.test(id)) return null;
  const [row] = await d.db.select().from(intents).where(eq(intents.id, id)).limit(1);
  return row ?? null;
}

export async function loadMarket(d: Deps, id: string): Promise<MarketRow | null> {
  const [row] = await d.db.select().from(markets).where(eq(markets.id, id)).limit(1);
  return row ?? null;
}

/** Pending past expiry → mark expired (guarded update, so a concurrent approve wins). */
export async function settleExpiry(d: Deps, row: IntentRow): Promise<IntentRow> {
  if (row.status !== "pending" || d.now() < row.expiresAt) return row;
  const [u] = await d.db
    .update(intents)
    .set({ status: "expired", updatedAt: d.now() })
    .where(and(eq(intents.id, row.id), eq(intents.status, "pending")))
    .returning();
  return u ?? (await loadIntent(d, row.id)) ?? row;
}

/** Read-only chain check for an approved intent. The keeper owns writing `filled`/`failed` (§7.3 step 5). */
async function chainState(d: Deps, row: IntentRow): Promise<"waiting" | "done" | "failed"> {
  if (!row.txSig) return "waiting";
  try {
    const { value } = await d.conn[row.network].getSignatureStatuses([row.txSig], { searchTransactionHistory: true });
    const s = value[0];
    if (!s) return "waiting";
    if (s.err) return "failed";
    return s.confirmationStatus === "confirmed" || s.confirmationStatus === "finalized" ? "done" : "waiting";
  } catch {
    return "waiting";
  }
}

function pageState(status: IntentStatus, chain: "waiting" | "done" | "failed" | null): IntentSummary["state"] {
  switch (status) {
    case "pending":
      return "pending";
    case "approved":
      return chain ?? "waiting";
    case "filled":
      return "done";
    case "failed":
      return "failed";
    case "expired":
      return "expired";
    case "cancelled":
      return "cancelled";
  }
}

export async function intentSummary(d: Deps, id: string): Promise<IntentSummary | null> {
  const loaded = await loadIntent(d, id);
  if (!loaded || loaded.kind !== "prediction_buy") return null;
  const row = await settleExpiry(d, loaded);
  const p = parsePredictionParams(row.params);
  const q = parsePredictionQuote(row.quote);
  if (!p || !q || row.minOutput === null) return null;
  const m = await loadMarket(d, p.marketId);
  if (!m) return null;

  const mode = modeOf(row.network);
  const chain = row.status === "approved" ? await chainState(d, row) : null;
  const r = web.approve.rows;
  const settlesBy = m.kind === "price" ? "Pyth price feed (automatic)" : (m.sources[0]?.name ?? "Nana");
  return {
    id: row.id,
    state: pageState(row.status, chain),
    mode,
    network: row.network,
    side: p.side,
    title: `Buy ${p.side.toUpperCase()}`,
    question: m.question,
    yesMeans: m.yesMeans,
    noMeans: m.noMeans,
    rows: [
      { label: r.youPay, value: money(p.amountIn, mode), strong: true },
      { label: r.fee, value: money(q.fee, mode) },
      { label: r.mostLose, value: money(p.amountIn, mode), strong: true },
      // Round the payout DOWN to the cent so it never shows more than the shares pay.
      { label: r.getIfRight, value: `${money((q.expectedOut / 10_000n) * 10_000n, mode)} (${shares(q.expectedOut)})` },
      { label: r.lowest, value: shares(row.minOutput) },
      { label: r.ends, value: utcShort(m.closesAt) },
      { label: r.settles, value: settlesBy },
    ],
    message: payMessage({ side: p.side, amountIn: p.amountIn, question: m.question, closesAt: m.closesAt, mode }),
    expiresAt: row.expiresAt.toISOString(),
    closesAt: m.closesAt.toISOString(),
    txSig: row.txSig,
    explorerUrl: row.txSig ? solscanTxUrl(row.txSig, cluster(row.network)) : null,
  };
}

// ---------------------------------------------------------------- Solana Pay POST

export type PayResult =
  | { ok: true; transaction: string; message: string }
  | { ok: false; http: 400 | 403 | 404 | 409 | 410 | 422 | 503; code: ErrorCode; message: string };

const fail = (http: Extract<PayResult, { ok: false }>["http"], code: ErrorCode, vars?: Record<string, string>): PayResult => ({
  ok: false,
  http,
  code,
  message: errorText(code, vars),
});

const short = (k: string) => `${k.slice(0, 4)}…${k.slice(-4)}`;

async function linkedWallet(d: Deps, userId: string, network: Network): Promise<string | null> {
  const [w] = await d.db
    .select({ pubkey: wallets.pubkey })
    .from(wallets)
    .where(and(eq(wallets.userId, userId), eq(wallets.network, network), eq(wallets.kind, "linked")))
    .limit(1);
  return w?.pubkey ?? null;
}

function parseAccount(account: unknown): PublicKey | null {
  if (typeof account !== "string" || account.length < 32 || account.length > 44) return null;
  try {
    return new PublicKey(account);
  } catch {
    return null;
  }
}

/**
 * POST /api/pay/:id { account } — re-check, re-quote by simulating the exact tx, return it unsigned.
 * One intent → at most one landable transaction: a re-POST while the last build is still valid
 * returns the same bytes; a reference already seen on-chain means the intent is used.
 */
export async function buildPayTx(d: Deps, id: string, account: unknown): Promise<PayResult> {
  if (d.env.TRADING_PAUSED) return fail(503, "PAUSED");
  const signer = parseAccount(account);
  if (!signer) return fail(400, "BAD_WALLET");
  const loaded = await loadIntent(d, id);
  if (!loaded || loaded.kind !== "prediction_buy") return fail(404, "NOT_FOUND");
  const row = await settleExpiry(d, loaded);
  const gate = payable(row.status, row.expiresAt, d.now());
  if (!gate.ok) return fail(gate.http, gate.code);

  const p = parsePredictionParams(row.params);
  if (!p || row.minOutput === null) return fail(422, "INTERNAL");
  const m = await loadMarket(d, p.marketId);
  if (!m || m.network !== row.network) return fail(404, "NOT_FOUND");
  if (m.status !== "open" || d.now().getTime() >= m.closesAt.getTime() - LIMITS.tradeCutoffMs) return fail(409, "MARKET_EXPIRED");

  const net = row.network;
  const conn = d.conn[net];
  const linked = await linkedWallet(d, row.userId, net);
  if (linked && linked !== signer.toBase58()) return fail(403, "WRONG_WALLET", { wallet: short(linked) });

  // Already landed via another path (e.g. QR) but not yet reported → treat as used.
  try {
    const seen = await conn.getSignaturesForAddress(new PublicKey(row.reference), { limit: 1 });
    if (seen.length) {
      await markApproved(d, row, seen[0]!.signature, null);
      return fail(409, "INTENT_USED");
    }
  } catch {
    return fail(503, "RPC_BUSY");
  }

  const message = payMessage({ side: p.side, amountIn: p.amountIn, question: m.question, closesAt: m.closesAt, mode: modeOf(net) });

  // Same wallet, last build still landable → same bytes (no second swap possible).
  if (row.builtTx && row.builtFor === signer.toBase58() && row.builtValidHeight !== null) {
    try {
      const height = await conn.getBlockHeight("confirmed");
      if (height <= row.builtValidHeight) return { ok: true, transaction: row.builtTx, message };
    } catch {
      return fail(503, "RPC_BUSY");
    }
  }

  let account_: MarketAccount;
  try {
    account_ = (await d.pm[net].program.account.market.fetch(new PublicKey(m.marketPda))) as MarketAccount;
  } catch {
    return fail(503, "RPC_BUSY");
  }

  let res: Awaited<ReturnType<typeof buildAndSimulateSwap>>;
  try {
    res = await buildAndSimulateSwap({
      client: d.pm[net],
      conn,
      signer,
      market: new PublicKey(m.marketPda),
      marketAccount: account_,
      direction: buyDirection(p.side),
      amountIn: p.amountIn,
      minOutput: row.minOutput,
      reference: new PublicKey(row.reference),
    });
  } catch (err) {
    d.log.warn({ intent: row.id, err: String(err) }, "pay build failed");
    return fail(503, "RPC_BUSY");
  }

  if (!res.ok) {
    const code = res.errorName ? codeFromPmAmmError(res.errorName) : (res.logs ?? []).some((l) => /insufficient funds/i.test(l)) ? "INSUFFICIENT_BALANCE" : "INTERNAL";
    d.log.info({ intent: row.id, code, err: res.error }, "pay simulation refused");
    return fail(422, code, { unit: "USDC", have: "less than this trade needs" });
  }
  // Belt and braces: the on-chain minOutput already enforces this.
  if (res.built.output < row.minOutput) return fail(409, "PRICE_MOVED");

  await d.db
    .update(intents)
    .set({ builtTx: res.built.base64, builtFor: signer.toBase58(), builtValidHeight: res.built.lastValidBlockHeight, updatedAt: d.now() })
    .where(and(eq(intents.id, row.id), eq(intents.status, "pending")));
  await d.db.insert(auditLog).values({ actorUserId: row.userId, action: "intent.built", target: row.id, data: { account: signer.toBase58(), output: res.built.output.toString() } });
  return { ok: true, transaction: res.built.base64, message };
}

// ---------------------------------------------------------------- page reports a signature

async function markApproved(d: Deps, row: IntentRow, signature: string, account: string | null): Promise<boolean> {
  const [u] = await d.db
    .update(intents)
    .set({ status: "approved", txSig: signature, updatedAt: d.now() })
    .where(and(eq(intents.id, row.id), eq(intents.status, "pending")))
    .returning({ id: intents.id });
  if (!u) return false;
  // First real approval links the wallet that actually signed (§7.3 step 4).
  if (account && !(await linkedWallet(d, row.userId, row.network))) {
    await d.db.insert(wallets).values({ userId: row.userId, network: row.network, pubkey: account, kind: "linked" }).onConflictDoNothing();
  }
  await d.db.insert(auditLog).values({ actorUserId: row.userId, action: "intent.submitted", target: row.id, data: { signature, account } });
  return true;
}

/**
 * POST /api/intents/:id/submitted { signature, account }.
 * The intent id is the capability (unguessable v4 + expiry), and `account` must be the wallet the
 * transaction was built for. The keeper still verifies on-chain before anything is called filled.
 * VERIFY: §11 asks for a session here; switch to the Better Auth session once web sign-in exists.
 */
export async function reportSubmitted(d: Deps, id: string, signature: unknown, account: unknown): Promise<{ http: 200 | 400 | 404 | 409; code?: ErrorCode }> {
  if (typeof signature !== "string" || !SIG.test(signature) || typeof account !== "string") return { http: 400 };
  const row = await loadIntent(d, id);
  if (!row) return { http: 404, code: "NOT_FOUND" };
  if (row.status !== "pending") return row.txSig === signature ? { http: 200 } : { http: 409, code: "INTENT_USED" };
  if (!row.builtFor || row.builtFor !== account) return { http: 400 };
  return (await markApproved(d, row, signature, account)) ? { http: 200 } : { http: 409, code: "INTENT_USED" };
}
