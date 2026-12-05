/** Intent state machine (§7.6) + idempotency. */
import { createHash } from "node:crypto";

export type IntentStatus = "pending" | "approved" | "filled" | "failed" | "expired" | "cancelled";
export const INTENT_TTL_MS = 10 * 60_000;

const TRANSITIONS: Record<IntentStatus, readonly IntentStatus[]> = {
  pending: ["approved", "expired", "cancelled"],
  approved: ["filled", "failed"],
  filled: [],
  failed: [],
  expired: [],
  cancelled: [],
};

export const canTransition = (from: IntentStatus, to: IntentStatus) => TRANSITIONS[from].includes(to);

export function transition(from: IntentStatus, to: IntentStatus): IntentStatus {
  if (!canTransition(from, to)) throw new IntentTransitionError(from, to);
  return to;
}

export class IntentTransitionError extends Error {
  constructor(
    readonly from: IntentStatus,
    readonly to: IntentStatus,
  ) {
    super(`intent cannot go from ${from} to ${to}`);
    this.name = "IntentTransitionError";
  }
}

export const isTerminal = (s: IntentStatus) => TRANSITIONS[s].length === 0;

/** Pending and past expiry → caller must mark expired. */
export const isExpired = (status: IntentStatus, expiresAt: Date, now: Date) => status === "pending" && now >= expiresAt;

/**
 * Can a wallet POST build a tx for this intent? One intent → at most one transaction.
 * Returns the HTTP-ish outcome the pay endpoint should send.
 */
export function payable(status: IntentStatus, expiresAt: Date, now: Date): { ok: true } | { ok: false; http: 409 | 410; code: "INTENT_USED" | "INTENT_EXPIRED" } {
  if (status !== "pending") return status === "expired" ? { ok: false, http: 410, code: "INTENT_EXPIRED" } : { ok: false, http: 409, code: "INTENT_USED" };
  if (now >= expiresAt) return { ok: false, http: 410, code: "INTENT_EXPIRED" };
  return { ok: true };
}

/** Idempotency key: hash(user + canonical params + minute). Same request in the same minute → same key. */
export function idemKey(userId: string, params: Record<string, unknown>, now: Date): string {
  const minute = Math.floor(now.getTime() / 60_000);
  const canon = JSON.stringify(params, (_k, v: unknown) =>
    typeof v === "bigint" ? v.toString() : v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v,
  );
  return createHash("sha256").update(`${userId}|${canon}|${minute}`).digest("hex");
}

/**
 * Stored payloads for a `prediction_buy` intent. bigints are decimal strings in jsonb.
 * These are written by `place_prediction` and are the ONLY source for the approval page and
 * Solana Pay message (§13 canonical summaries).
 */
export type PredictionParams = { marketId: string; side: "yes" | "no"; amountIn: bigint };
export type PredictionQuote = { fee: bigint; expectedOut: bigint; avgPrice: number; poolPrice: number };

const DEC = /^\d{1,20}$/;
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

export function parsePredictionParams(x: unknown): PredictionParams | null {
  if (!isObj(x)) return null;
  const { marketId, side, amountIn } = x;
  if (typeof marketId !== "string" || !marketId || (side !== "yes" && side !== "no")) return null;
  if (typeof amountIn !== "string" || !DEC.test(amountIn)) return null;
  return { marketId, side, amountIn: BigInt(amountIn) };
}

export function parsePredictionQuote(x: unknown): PredictionQuote | null {
  if (!isObj(x)) return null;
  const { fee, expectedOut, avgPrice, poolPrice } = x;
  if (typeof fee !== "string" || !DEC.test(fee) || typeof expectedOut !== "string" || !DEC.test(expectedOut)) return null;
  if (typeof avgPrice !== "number" || typeof poolPrice !== "number" || !(avgPrice > 0 && avgPrice < 1) || !(poolPrice > 0 && poolPrice < 1)) return null;
  return { fee: BigInt(fee), expectedOut: BigInt(expectedOut), avgPrice, poolPrice };
}

export const encodePredictionParams = (p: PredictionParams) => ({ marketId: p.marketId, side: p.side, amountIn: p.amountIn.toString() });
export const encodePredictionQuote = (q: PredictionQuote) => ({ fee: q.fee.toString(), expectedOut: q.expectedOut.toString(), avgPrice: q.avgPrice, poolPrice: q.poolPrice });
