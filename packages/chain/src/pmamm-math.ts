/**
 * Unit-free pm-AMM pricing. The pm-AMM invariant (Moallemi & Robinson 2024), with u = (y − x)/L:
 *   y = L·(u·Φ(u) + φ(u)),   x = L·(u·Φ(u) + φ(u) − u),   price_YES = Φ(u)
 * (matches @pm-amm/sdk/math priceFromReserves/findXFromY/findYFromX).
 * The ratio x/y depends on u only, so we can recover u — and the price — from reserves without
 * knowing L_eff, its time unit, or the fixed-point scale of the reserves. Resolves open question #4
 * for pricing purposes; amounts come from a simulated transaction (see quote.ts).
 */

const SQRT2 = Math.SQRT2;
export const phi = (z: number) => Math.exp((-z * z) / 2) / Math.sqrt(2 * Math.PI);

function erfc(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const r =
    t *
    Math.exp(
      -z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))),
    );
  return x >= 0 ? r : 2 - r;
}
export const capitalPhi = (z: number) => 0.5 * erfc(-z / SQRT2);

/** g(u) = x/y as a function of u; strictly decreasing from +∞ (u→−∞) to 0 (u→+∞). */
const ratio = (u: number) => {
  const y = u * capitalPhi(u) + phi(u);
  return (y - u) / y;
};

/** Solve u from reserves (any common unit). */
export function solveU(reserveYes: number, reserveNo: number): number {
  if (!(reserveYes >= 0) || !(reserveNo >= 0) || (reserveYes === 0 && reserveNo === 0)) throw new Error("bad reserves");
  if (reserveNo === 0) return -8; // all YES in pool → YES ~free
  if (reserveYes === 0) return 8;
  const target = reserveYes / reserveNo;
  let lo = -8;
  let hi = 8;
  for (let k = 0; k < 200; k++) {
    const mid = (lo + hi) / 2;
    if (ratio(mid) > target) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** YES price in [0,1] from reserves. x = reserveYes, y = reserveNo (SDK priceFromReserves(x, y, L) = Φ((y−x)/L)). */
export const yesPriceFromReserves = (reserveYes: number, reserveNo: number) => capitalPhi(solveU(reserveYes, reserveNo));

/** Current L_eff from reserves (in reserve units). */
export function lEffFromReserves(reserveYes: number, reserveNo: number): number {
  const u = solveU(reserveYes, reserveNo);
  return Math.abs(u) < 1e-12 ? reserveNo / phi(0) : (reserveNo - reserveYes) / u;
}

/** Time-decay factor L(t)/L(t0) = sqrt((T−t)/(T−t0)); the time unit cancels. */
export const decayFactor = (endTs: number, lastTs: number, nowTs: number) =>
  nowTs >= endTs ? 0 : Math.sqrt((endTs - nowTs) / Math.max(1e-9, endTs - lastTs));
