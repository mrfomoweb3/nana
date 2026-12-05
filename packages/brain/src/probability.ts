/** Probability model for price markets (§6.3). Pure functions. */

/** erf via W. J. Cody-style rational approx (Numerical Recipes erfc, |err| < 1.2e-7). */
export function erfc(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const r =
    t *
    Math.exp(
      -z * z -
        1.26551223 +
        t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))),
    );
  return x >= 0 ? r : 2 - r;
}

/** Standard normal CDF Φ. */
export const normCdf = (x: number): number => 0.5 * erfc(-x / Math.SQRT2);

export const SIGMA_FLOOR = 0.2;
export const SIGMA_CAP = 3.0;
export const TILT_CAP_PP = 5;
export const FEE = 0.02;

export const clampSigma = (s: number) => Math.min(SIGMA_CAP, Math.max(SIGMA_FLOOR, Number.isFinite(s) ? s : SIGMA_FLOOR));

/** τ in years from hours. */
export const tauFromHours = (h: number) => Math.max(h, 0) / (24 * 365);

/**
 * P(S_T > K) under a lognormal with drift μ (annualised, default 0 = drift-neutral).
 * p = Φ((ln(S/K) + (μ − σ²/2)τ) / (σ√τ)).
 */
export function probAbove(S: number, K: number, sigma: number, tau: number, mu = 0): number {
  if (!(S > 0) || !(K > 0)) throw new Error("price and strike must be positive");
  if (tau <= 0) return S > K ? 1 : 0;
  const s = clampSigma(sigma);
  const d = (Math.log(S / K) + (mu - (s * s) / 2) * tau) / (s * Math.sqrt(tau));
  return normCdf(d);
}

export type ModelInput = {
  spot: number;
  strike: number;
  hoursToClose: number;
  volAnnual: number;
  trend: "up" | "down" | "sideways";
  /** last ≥4 MACD histogram values, oldest first */
  macdHist: readonly number[];
};

/** |MACD hist| strictly rising over the last 3 bars. */
export function histRising(h: readonly number[]): boolean {
  if (h.length < 4) return false;
  const a = h.slice(-4).map(Math.abs);
  return a[1]! > a[0]! && a[2]! > a[1]! && a[3]! > a[2]!;
}

export function modelYes(i: ModelInput): { p: number; tiltApplied: boolean } {
  const sigma = clampSigma(i.volAnnual);
  const tau = tauFromHours(i.hoursToClose);
  const base = probAbove(i.spot, i.strike, sigma, tau);
  if (i.trend === "sideways" || !histRising(i.macdHist)) return { p: base, tiltApplied: false };
  const mu = (i.trend === "up" ? 0.5 : -0.5) * sigma;
  const tilted = probAbove(i.spot, i.strike, sigma, tau, mu);
  const cap = TILT_CAP_PP / 100;
  const p = Math.min(base + cap, Math.max(base - cap, tilted));
  return { p, tiltApplied: true };
}

/** What one share really costs after the 2% fee on the USDC side. */
export const effectiveCost = (price: number) => price / (1 - FEE);

export type Verdict = "looks_cheap" | "fair" | "looks_expensive";
export const verdictFromEdge = (edgePp: number): Verdict => (edgePp >= 5 ? "looks_cheap" : edgePp <= -5 ? "looks_expensive" : "fair");

/** Edge in percentage points for YES and NO given model p and market YES price. */
export function edges(pModel: number, marketYes: number) {
  const yesCost = effectiveCost(marketYes);
  const noCost = effectiveCost(1 - marketYes);
  const yesEdgePp = (pModel - yesCost) * 100;
  const noEdgePp = (1 - pModel - noCost) * 100;
  return { yesCost, noCost, yesEdgePp, noEdgePp, verdict: verdictFromEdge(yesEdgePp) };
}
