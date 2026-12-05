/**
 * Pyth Benchmarks + Hermes (§2.4). Every request needs `Authorization: Bearer $PYTH_API_KEY`
 * (since 2026-08-26). Endpoints are as documented in NANA_BUILD.md §2.4.
 */
import type { Candle } from "./indicators.js";

const BENCHMARKS = "https://benchmarks.pyth.network";
const HERMES = "https://hermes.pyth.network";

export type Timeframe = "1h" | "4h" | "1d";
export const TIMEFRAMES: Record<Timeframe, { resolution: "60" | "1D"; seconds: number; bars: number; barsPerYear: number; aggregate: number }> = {
  "1h": { resolution: "60", seconds: 3600, bars: 500, barsPerYear: 24 * 365, aggregate: 1 },
  "4h": { resolution: "60", seconds: 4 * 3600, bars: 500, barsPerYear: 6 * 365, aggregate: 4 },
  "1d": { resolution: "1D", seconds: 86400, bars: 365, barsPerYear: 365, aggregate: 1 },
};

export class ChartLateError extends Error {
  constructor(msg = "chart data late") {
    super(msg);
    this.name = "ChartLateError";
  }
}

type Fetch = typeof fetch;

async function getJson(url: string, apiKey: string, f: Fetch): Promise<unknown> {
  const res = await f(url, { headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" } });
  if (!res.ok) throw new Error(`pyth ${res.status} ${new URL(url).pathname}`);
  return res.json();
}

type TvHistory = { s: string; t?: number[]; o?: number[]; h?: number[]; l?: number[]; c?: number[]; v?: number[] };

export function parseTvHistory(j: TvHistory): Candle[] {
  if (j.s !== "ok" || !j.t) return [];
  return j.t.map((t, i) => ({ t, o: j.o![i]!, h: j.h![i]!, l: j.l![i]!, c: j.c![i]!, v: j.v?.[i] ?? 0 }));
}

/** Aggregate candles into buckets of `seconds`, aligned to UTC epoch. Drops an incomplete first bucket. */
export function aggregate(c: readonly Candle[], seconds: number): Candle[] {
  const out: Candle[] = [];
  for (const bar of c) {
    const bucket = Math.floor(bar.t / seconds) * seconds;
    const cur = out[out.length - 1];
    if (cur && cur.t === bucket) {
      cur.h = Math.max(cur.h, bar.h);
      cur.l = Math.min(cur.l, bar.l);
      cur.c = bar.c;
      cur.v += bar.v;
    } else out.push({ t: bucket, o: bar.o, h: bar.h, l: bar.l, c: bar.c, v: bar.v });
  }
  if (out.length && c.length && c[0]!.t !== out[0]!.t) out.shift();
  return out;
}

export async function fetchCandles(
  asset: "SOL" | "BTC" | "ETH",
  tf: Timeframe,
  apiKey: string,
  opts: { now?: number; fetch?: Fetch } = {},
): Promise<Candle[]> {
  const f = opts.fetch ?? fetch;
  const now = Math.floor((opts.now ?? Date.now()) / 1000);
  const spec = TIMEFRAMES[tf];
  const from = now - spec.bars * spec.seconds;
  const url = `${BENCHMARKS}/v1/shims/tradingview/history?symbol=Crypto.${asset}/USD&resolution=${spec.resolution}&from=${from}&to=${now}`;
  const raw = parseTvHistory((await getJson(url, apiKey, f)) as TvHistory);
  const candles = spec.aggregate > 1 ? aggregate(raw, spec.seconds) : raw;
  assertFresh(candles, spec.seconds, now);
  return candles;
}

/** Reject if fewer than 60 bars or last bar older than 2× resolution (§6.1). */
export function assertFresh(c: readonly Candle[], barSeconds: number, nowSec: number): void {
  if (c.length < 60) throw new ChartLateError(`only ${c.length} bars`);
  const lastT = c[c.length - 1]!.t;
  // bar timestamp is the bar open; a bar is "late" when its open is more than 2 bars behind now
  if (nowSec - lastT > 2 * barSeconds) throw new ChartLateError("last bar too old");
}

export type PythPrice = { feedId: string; price: number; conf: number; expo: number; publishTime: number };

type HermesParsed = { id: string; price: { price: string; conf: string; expo: number; publish_time: number } };

function fromParsed(p: HermesParsed): PythPrice {
  const scale = 10 ** p.price.expo;
  return { feedId: p.id, price: Number(p.price.price) * scale, conf: Number(p.price.conf) * scale, expo: p.price.expo, publishTime: p.price.publish_time };
}

export async function latestPrice(feedId: string, apiKey: string, f: Fetch = fetch): Promise<PythPrice> {
  const j = (await getJson(`${HERMES}/v2/updates/price/latest?ids[]=${feedId}&parsed=true`, apiKey, f)) as { parsed?: HermesParsed[] };
  const p = j.parsed?.[0];
  if (!p) throw new Error("pyth: no parsed price");
  return fromParsed(p);
}

/** Price at a unix timestamp from Benchmarks (settlement evidence). Returns the raw JSON too.
 * VERIFY (Day-1 spike 4): response shape of /v1/updates/price/{ts} — assumed Hermes-style `parsed[]`. */
export async function priceAt(feedId: string, unixTs: number, apiKey: string, f: Fetch = fetch): Promise<{ price: PythPrice; raw: unknown }> {
  const raw = await getJson(`${BENCHMARKS}/v1/updates/price/${unixTs}?ids[]=${feedId}&parsed=true`, apiKey, f);
  const parsed = (raw as { parsed?: HermesParsed[] }).parsed?.[0];
  if (!parsed) throw new Error("pyth: no parsed price at timestamp");
  return { price: fromParsed(parsed), raw };
}

/** Refuse to settle when confidence is wider than 0.5% of price (§2.4). */
export const confidenceOk = (p: PythPrice, maxRatio = 0.005) => p.price > 0 && p.conf / p.price <= maxRatio;
