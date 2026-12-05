/** Simple-perps guidance (§6.4). Pure. */

/** Paper engine liquidates when equity ≤ 1% of size (§7.2). */
export const MAINTENANCE = 0.01;
/** Per-side trading fee used for max-loss estimates. VERIFY against Jupiter Perps fees for Real mode. */
export const PERP_FEE_BPS = 6;

export type PerpPlanInput = {
  direction: "up" | "down";
  entry: number;
  atr: number;
  collateralUsd: number;
  leverage: number;
};

export type PerpPlan = {
  direction: "up" | "down";
  stopPrice: number;
  takeProfit: number;
  liqPrice: number;
  maxLossUsd: number;
  sizeUsd: number;
  ok: boolean;
  /** why the plan is refused, when ok is false */
  reason?: "stop_too_close_to_liquidation" | "bad_input";
};

export function liquidationPrice(direction: "up" | "down", entry: number, leverage: number): number {
  return direction === "up" ? entry * (1 + MAINTENANCE - 1 / leverage) : entry * (1 - MAINTENANCE + 1 / leverage);
}

export function planPerp(i: PerpPlanInput): PerpPlan {
  const { direction, entry, atr, collateralUsd, leverage } = i;
  const sizeUsd = collateralUsd * leverage;
  if (!(entry > 0) || !(atr > 0) || !(collateralUsd > 0) || !(leverage >= 1)) {
    return { direction, stopPrice: 0, takeProfit: 0, liqPrice: 0, maxLossUsd: 0, sizeUsd, ok: false, reason: "bad_input" };
  }
  const stopDist = 1.5 * atr;
  const sign = direction === "up" ? 1 : -1;
  const stopPrice = entry - sign * stopDist;
  const takeProfit = entry + sign * 2 * stopDist;
  const liqPrice = liquidationPrice(direction, entry, leverage);
  const fees = (2 * sizeUsd * PERP_FEE_BPS) / 10_000;
  const maxLossUsd = Math.min(collateralUsd, sizeUsd * (stopDist / entry) + fees);
  // stop must sit at least 1×ATR before liquidation
  const gap = direction === "up" ? stopPrice - liqPrice : liqPrice - stopPrice;
  const ok = gap >= atr;
  return { direction, stopPrice, takeProfit, liqPrice, maxLossUsd, sizeUsd, ok, ...(ok ? {} : { reason: "stop_too_close_to_liquidation" as const }) };
}
