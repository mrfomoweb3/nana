import type { Candle } from "../indicators.js";
/** Deterministic pseudo-random walk (mulberry32), 300 hourly bars. */
function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function makeCandles(n = 300, seed = 42, start = 140, drift = 0): Candle[] {
  const r = rng(seed);
  const out: Candle[] = [];
  let p = start;
  for (let i = 0; i < n; i++) {
    const o = p;
    const c = o * Math.exp((r() - 0.5) * 0.02 + drift);
    const h = Math.max(o, c) * (1 + r() * 0.006);
    const l = Math.min(o, c) * (1 - r() * 0.006);
    out.push({ t: 1_700_000_000 + i * 3600, o, h, l, c, v: 1000 + r() * 100 });
    p = c;
  }
  return out;
}
