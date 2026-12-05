import "server-only";
import { unstable_cache } from "next/cache";
import { analyze, coinbaseCandles, ema, macd, modelYes, rsi, type BrainReport, type Candle } from "@nana/brain";

export type Asset = "SOL" | "BTC" | "ETH";
export const ASSETS: Asset[] = ["SOL", "BTC", "ETH"];
const STEP: Record<Asset, number> = { SOL: 1, ETH: 25, BTC: 500 };

export type Point = { time: number; value: number };
export type Tomorrow = { strike: number; chance: number };
export type AssetData = {
  asset: Asset;
  candles: Candle[];
  ema20: Point[];
  ema50: Point[];
  rsi: Point[];
  report: BrainReport;
  tomorrow: Tomorrow[];
  change24h: number;
};
export type LiveData = { source: "Pyth" | "Coinbase public API"; asOf: string; assets: AssetData[] };

const series = (c: Candle[], vals: number[]): Point[] =>
  vals.flatMap((v, i) => (Number.isFinite(v) ? [{ time: c[i]!.t, value: v }] : []));

function build(asset: Asset, candles: Candle[], now: Date): AssetData {
  const closes = candles.map((x) => x.c);
  const report = analyze({ asset, timeframe: "1h", candles, now, callId: "landing", learn: true });
  const hist = macd(closes).filter((x): x is NonNullable<typeof x> => x !== null).slice(-4).map((x) => x.hist);
  const spot = report.price;
  const step = STEP[asset];
  const strikes = [...new Set([0.95, 1, 1.05].map((m) => Math.round((spot * m) / step) * step))];
  const tomorrow = strikes.map((strike) => ({
    strike,
    chance: modelYes({ spot, strike, hoursToClose: 24, volAnnual: report.volAnnual, trend: report.trend, macdHist: hist }).p,
  }));
  const dayAgo = candles[Math.max(0, candles.length - 25)]!.c;
  return {
    asset,
    candles: candles.slice(-200),
    ema20: series(candles, ema(closes, 20)).slice(-200),
    ema50: series(candles, ema(closes, 50)).slice(-200),
    rsi: series(candles, rsi(closes, 14)).slice(-200),
    report,
    tomorrow,
    change24h: (spot - dayAgo) / dayAgo,
  };
}

async function readLiveData(): Promise<LiveData | null> {
  const now = new Date();
  try {
    const all = await Promise.all(
      ASSETS.map(async (a) => {
        const c = await coinbaseCandles(a, 3600); // Pyth's candle route is gone (404); see chart.ts
        return build(a, c, now);
      }),
    );
    return { source: "Coinbase public API", asOf: now.toISOString(), assets: all };
  } catch (err) {
    console.error("live data failed", err);
    return null;
  }
}

/** 60 s cache of the computed result. */
export const getLiveData = unstable_cache(readLiveData, ["live-data-v1"], { revalidate: 60 });
