/**
 * Pure indicator functions (§6.2). Every output array is aligned to the input:
 * index i is the value at bar i, NaN until enough bars exist.
 */

export type Candle = { t: number; o: number; h: number; l: number; c: number; v: number };

const nanArray = (n: number) => new Array<number>(n).fill(Number.NaN);

export function sma(values: readonly number[], n: number): number[] {
  const out = nanArray(values.length);
  if (n <= 0) return out;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i]!;
    if (i >= n) sum -= values[i - n]!;
    if (i >= n - 1) out[i] = sum / n;
  }
  return out;
}

/** EMA seeded with the SMA of the first n values, k = 2/(n+1). */
export function ema(values: readonly number[], n: number): number[] {
  const out = nanArray(values.length);
  if (values.length < n || n <= 0) return out;
  const k = 2 / (n + 1);
  let prev = 0;
  for (let i = 0; i < n; i++) prev += values[i]!;
  prev /= n;
  out[n - 1] = prev;
  for (let i = n; i < values.length; i++) {
    prev = values[i]! * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

/** EMA over a series that starts with NaNs: seeds on the first n finite values. */
function emaFinite(values: readonly number[], n: number): number[] {
  const start = values.findIndex((v) => Number.isFinite(v));
  const out = nanArray(values.length);
  if (start < 0) return out;
  const tail = ema(values.slice(start), n);
  for (let i = 0; i < tail.length; i++) out[start + i] = tail[i]!;
  return out;
}

/** Wilder smoothing seeded with the simple mean of the first n values. */
function wilder(values: readonly number[], n: number, startAt = 0): number[] {
  const out = nanArray(values.length);
  if (values.length - startAt < n) return out;
  let prev = 0;
  for (let i = startAt; i < startAt + n; i++) prev += values[i]!;
  prev /= n;
  out[startAt + n - 1] = prev;
  for (let i = startAt + n; i < values.length; i++) {
    prev = (prev * (n - 1) + values[i]!) / n;
    out[i] = prev;
  }
  return out;
}

/** RSI (Wilder). First value at index n. */
export function rsi(closes: readonly number[], n = 14): number[] {
  const out = nanArray(closes.length);
  if (closes.length <= n) return out;
  const gains = new Array<number>(closes.length).fill(0);
  const losses = new Array<number>(closes.length).fill(0);
  for (let i = 1; i < closes.length; i++) {
    const d = closes[i]! - closes[i - 1]!;
    gains[i] = d > 0 ? d : 0;
    losses[i] = d < 0 ? -d : 0;
  }
  const ag = wilder(gains, n, 1);
  const al = wilder(losses, n, 1);
  for (let i = n; i < closes.length; i++) {
    const g = ag[i]!;
    const l = al[i]!;
    out[i] = l === 0 ? (g === 0 ? 50 : 100) : 100 - 100 / (1 + g / l);
  }
  return out;
}

export function trueRange(c: readonly Candle[]): number[] {
  return c.map((bar, i) => {
    if (i === 0) return bar.h - bar.l;
    const pc = c[i - 1]!.c;
    return Math.max(bar.h - bar.l, Math.abs(bar.h - pc), Math.abs(bar.l - pc));
  });
}

/** ATR (Wilder). True range needs a previous close, so it seeds on bars 1..n; first value at index n. */
export function atr(c: readonly Candle[], n = 14): number[] {
  return wilder(trueRange(c), n, 1);
}

export type Bollinger = { middle: number; upper: number; lower: number };
/** Bollinger bands with population standard deviation. */
export function bollinger(closes: readonly number[], n = 20, k = 2): (Bollinger | null)[] {
  const mid = sma(closes, n);
  return closes.map((_, i) => {
    if (i < n - 1) return null;
    const m = mid[i]!;
    let s = 0;
    for (let j = i - n + 1; j <= i; j++) s += (closes[j]! - m) ** 2;
    const sd = Math.sqrt(s / n);
    return { middle: m, upper: m + k * sd, lower: m - k * sd };
  });
}

export type Macd = { line: number; signal: number; hist: number };
export function macd(closes: readonly number[], fast = 12, slow = 26, signal = 9): (Macd | null)[] {
  const f = ema(closes, fast);
  const s = ema(closes, slow);
  const line = closes.map((_, i) => f[i]! - s[i]!);
  const sig = emaFinite(line, signal);
  return closes.map((_, i) =>
    Number.isFinite(line[i]!) && Number.isFinite(sig[i]!) ? { line: line[i]!, signal: sig[i]!, hist: line[i]! - sig[i]! } : null,
  );
}

export function logReturns(closes: readonly number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < closes.length; i++) out.push(Math.log(closes[i]! / closes[i - 1]!));
  return out;
}

/**
 * EWMA realised volatility (RiskMetrics, λ = 0.94), annualised with √(bars per year).
 * Seeded with the sample variance of the first 20 returns (or all if fewer).
 */
export function realisedVol(closes: readonly number[], barsPerYear: number, lambda = 0.94): number {
  const r = logReturns(closes);
  if (r.length < 2) return Number.NaN;
  const seedN = Math.min(20, r.length);
  let variance = r.slice(0, seedN).reduce((a, x) => a + x * x, 0) / seedN;
  for (let i = seedN; i < r.length; i++) variance = lambda * variance + (1 - lambda) * r[i]! ** 2;
  return Math.sqrt(variance * barsPerYear);
}

export type Pivot = { index: number; price: number; kind: "high" | "low" };
/** Swing highs/lows: bar is strictly above (below) `left` bars before and `right` bars after. */
export function pivots(c: readonly Candle[], left = 3, right = 3): Pivot[] {
  const out: Pivot[] = [];
  for (let i = left; i < c.length - right; i++) {
    let isHigh = true;
    let isLow = true;
    for (let j = i - left; j <= i + right; j++) {
      if (j === i) continue;
      if (c[j]!.h >= c[i]!.h) isHigh = false;
      if (c[j]!.l <= c[i]!.l) isLow = false;
    }
    if (isHigh) out.push({ index: i, price: c[i]!.h, kind: "high" });
    if (isLow) out.push({ index: i, price: c[i]!.l, kind: "low" });
  }
  return out;
}

/** Cluster prices within `tol` of each other (average of cluster). Input any order. */
export function cluster(prices: readonly number[], tol: number): number[] {
  const sorted = [...prices].sort((a, b) => a - b);
  const groups: number[][] = [];
  for (const p of sorted) {
    const g = groups[groups.length - 1];
    if (g && p - g[g.length - 1]! <= tol) g.push(p);
    else groups.push([p]);
  }
  return groups.map((g) => g.reduce((a, b) => a + b, 0) / g.length);
}

/** 3 nearest supports below and resistances above the price, clustered within 0.5×ATR. */
export function supportResistance(c: readonly Candle[], price: number, atrValue: number, count = 3) {
  const piv = pivots(c);
  const tol = 0.5 * atrValue;
  const lows = cluster(piv.filter((p) => p.kind === "low").map((p) => p.price), tol);
  const highs = cluster(piv.filter((p) => p.kind === "high").map((p) => p.price), tol);
  const levels = cluster([...lows, ...highs], tol);
  const supports = levels.filter((x) => x < price).sort((a, b) => b - a).slice(0, count);
  const resistances = levels.filter((x) => x > price).sort((a, b) => a - b).slice(0, count);
  return { supports, resistances };
}

export const last = <T>(a: readonly T[]): T | undefined => a[a.length - 1];
