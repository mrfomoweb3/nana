/**
 * Free, keyless candles from Coinbase Exchange's public API (used while there is no Pyth API key).
 * Endpoint: GET https://api.exchange.coinbase.com/products/{A}-USD/candles?granularity=<s>
 * Rows: [time, low, high, open, close, volume], newest first, at most 300 per request.
 */
import { ChartLateError, TIMEFRAMES, aggregate, assertFresh, type Timeframe } from "./pyth.js";
import type { Candle } from "./indicators.js";

type Fetch = typeof fetch;
const BASE = "https://api.exchange.coinbase.com";

export async function coinbaseCandles(asset: "SOL" | "BTC" | "ETH", granularity: 60 | 3600 | 86400, f: Fetch = fetch, range?: { start: number; end: number }): Promise<Candle[]> {
  const q = range ? `&start=${new Date(range.start * 1000).toISOString()}&end=${new Date(range.end * 1000).toISOString()}` : "";
  let r: Response;
  try {
    r = await f(`${BASE}/products/${asset}-USD/candles?granularity=${granularity}${q}`, {
      headers: { "User-Agent": "nana", Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    } as RequestInit);
  } catch (err) {
    // Network/DNS failure or timeout: the chart is late, not a crash.
    throw new ChartLateError(`coinbase unreachable: ${String(err).slice(0, 80)}`);
  }
  if (!r.ok) throw new ChartLateError(`coinbase ${r.status}`);
  const rows = (await r.json()) as [number, number, number, number, number, number][];
  return rows.map(([t, l, h, o, c, v]) => ({ t, o, h, l, c, v })).sort((a, b) => a.t - b.t);
}

/** Same contract as fetchCandles (Pyth): ≥ 60 bars, fresh, 4h aggregated from 1h. */
export async function fetchExchangeCandles(asset: "SOL" | "BTC" | "ETH", tf: Timeframe, opts: { now?: number; fetch?: Fetch } = {}): Promise<Candle[]> {
  const now = Math.floor((opts.now ?? Date.now()) / 1000);
  const spec = TIMEFRAMES[tf];
  const raw = await coinbaseCandles(asset, tf === "1d" ? 86400 : 3600, opts.fetch);
  const candles = spec.aggregate > 1 ? aggregate(raw, spec.seconds) : raw;
  assertFresh(candles, spec.seconds, now);
  return candles;
}
