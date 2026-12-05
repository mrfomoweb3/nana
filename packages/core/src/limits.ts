/** Server-enforced limits (§4.3). The AI can only lower caps. */
import { LIMITS } from "@nana/config";
import type { ErrorCode } from "@nana/copy";

import type { Mode } from "./modes.js";

/** UTC day key; daily caps roll over at 00:00 UTC. */
export const utcDay = (d: Date): string => d.toISOString().slice(0, 10);

export type SpendCheck = {
  mode: Mode;
  kind: "prediction" | "perp";
  amount: bigint; // micro
  spentToday: bigint; // micro, sum of buys + collateral today (UTC)
  dailyCap: bigint; // micro (learn uses fixed LIMITS.learn.daily)
  /** real prediction per-trade cap for this user (default $10, never above $100) */
  perTradeCap?: bigint;
  openPositions: number;
  pendingIntents: number;
};

export type LimitResult = { ok: true } | { ok: false; code: ErrorCode; vars: Record<string, string | number | bigint> };

export function checkSpend(c: SpendCheck): LimitResult {
  if (c.amount <= 0n) return { ok: false, code: "BELOW_MIN", vars: { min: c.mode === "real" ? LIMITS.minRealTrade : 1n } };
  if (c.mode === "learn") {
    const per = c.kind === "perp" ? LIMITS.learn.perPerp : LIMITS.learn.perTrade;
    if (c.amount > per) return { ok: false, code: "PER_TRADE_LIMIT", vars: { max: per } };
    if (c.openPositions >= LIMITS.learn.openPositions) return { ok: false, code: "TOO_MANY_POSITIONS", vars: { n: c.openPositions } };
    const cap = LIMITS.learn.daily;
    if (c.spentToday + c.amount > cap) return { ok: false, code: "LIMIT_HIT", vars: { cap, left: cap > c.spentToday ? cap - c.spentToday : 0n } };
    return { ok: true };
  }
  if (c.kind === "prediction") {
    if (c.amount < LIMITS.minRealTrade) return { ok: false, code: "BELOW_MIN", vars: { min: LIMITS.minRealTrade } };
    const want = c.perTradeCap ?? LIMITS.real.perTradeDefault;
    const per = want > LIMITS.real.perTradeMax ? LIMITS.real.perTradeMax : want;
    if (c.amount > per) return { ok: false, code: "PER_TRADE_LIMIT", vars: { max: per } };
  } else {
    if (c.amount < LIMITS.real.perPerpMin) return { ok: false, code: "BELOW_MIN", vars: { min: LIMITS.real.perPerpMin } };
    if (c.amount > LIMITS.real.perPerpMax) return { ok: false, code: "PER_TRADE_LIMIT", vars: { max: LIMITS.real.perPerpMax } };
  }
  if (c.pendingIntents >= LIMITS.real.pendingIntents) return { ok: false, code: "TOO_MANY_PENDING", vars: { n: c.pendingIntents } };
  if (c.openPositions >= LIMITS.real.openPositions) return { ok: false, code: "TOO_MANY_POSITIONS", vars: { n: c.openPositions } };
  const cap = c.dailyCap > LIMITS.real.dailyMax ? LIMITS.real.dailyMax : c.dailyCap;
  if (c.spentToday + c.amount > cap) return { ok: false, code: "LIMIT_HIT", vars: { cap, left: cap > c.spentToday ? cap - c.spentToday : 0n } };
  return { ok: true };
}

export function checkLeverage(lev: number): boolean {
  return Number.isFinite(lev) && lev >= LIMITS.leverage.min && lev <= LIMITS.leverage.max;
}

/**
 * Daily-cap change requested through an AI tool. Lowering applies now.
 * Raising is never applied here — it must go through the web settings page with a signature + 24h delay.
 */
export function requestCapChange(current: bigint, requested: bigint): { applied: true; cap: bigint } | { applied: false; code: "RAISE_LIMIT_VIA_WEB" } {
  if (requested <= 0n) return { applied: true, cap: 0n };
  if (requested <= current) return { applied: true, cap: requested };
  return { applied: false, code: "RAISE_LIMIT_VIA_WEB" };
}

/** Web-page raise: takes effect 24h later, never above the hard max. */
export function scheduleCapRaise(requested: bigint, now: Date): { pendingCap: bigint; effectiveAt: Date } {
  const pendingCap = requested > LIMITS.real.dailyMax ? LIMITS.real.dailyMax : requested;
  return { pendingCap, effectiveAt: new Date(now.getTime() + 24 * 3600_000) };
}

/** Resolve the active cap, promoting a pending raise once its time has passed. */
export function effectiveCap(cap: bigint, pending: bigint | null, effectiveAt: Date | null, now: Date): bigint {
  return pending !== null && effectiveAt !== null && now >= effectiveAt ? pending : cap;
}
