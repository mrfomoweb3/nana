/** Builds the BrainReport (§6.5) from candles. Pure: data fetching happens elsewhere. */
import { NOT_A_PROMISE, CHART_CANT_SEE_NEWS, brainLines as L, odds } from "@nana/copy";
import { atr, bollinger, ema, last, macd, realisedVol, rsi, supportResistance, type Candle } from "./indicators.js";
import { planPerp } from "./perps.js";
import { edges, modelYes, type Verdict } from "./probability.js";
import { TIMEFRAMES, type Timeframe } from "./pyth.js";

export type Trend = "up" | "down" | "sideways";
export type Momentum = "oversold" | "normal" | "overbought";

export type BrainReport = {
  asset: "SOL" | "BTC" | "ETH";
  timeframe: Timeframe;
  asOf: string;
  price: number;
  trend: Trend;
  rsi: number;
  momentum: Momentum;
  atr: number;
  volAnnual: number;
  supports: number[];
  resistances: number[];
  macd: { line: number; signal: number; hist: number };
  bollinger: { middle: number; upper: number; lower: number };
  market?: {
    marketId: string;
    strike: number;
    closesAt: string;
    marketYes: number;
    modelYes: number;
    effectiveYesCost: number;
    edgePp: number;
    verdict: Verdict;
    tiltApplied: boolean;
  };
  perps?: { direction: "up" | "down" | "none"; stopPrice: number; takeProfit: number; liqPrice: number; maxLossUsd: number };
  plain: string[];
  teach?: string[];
  disclaimer: typeof NOT_A_PROMISE;
  callId: string;
};

export type AnalyzeInput = {
  asset: BrainReport["asset"];
  timeframe: Timeframe;
  candles: readonly Candle[];
  now: Date;
  callId: string;
  learn: boolean;
  market?: { marketId: string; strike: number; closesAt: string; marketYes: number };
  perps?: { direction?: "up" | "down"; collateralUsd: number; leverage: number };
};

export function trendLabel(close: number, e20: number, e50: number, e50Prev: number): Trend {
  if (close > e20 && e20 > e50 && e50 - e50Prev > 0) return "up";
  if (close < e20 && e20 < e50 && e50 - e50Prev < 0) return "down";
  return "sideways";
}

export const momentumLabel = (r: number): Momentum => (r < 30 ? "oversold" : r > 70 ? "overbought" : "normal");

export function analyze(i: AnalyzeInput): BrainReport {
  const c = i.candles;
  if (c.length < 60) throw new Error("not enough bars");
  const closes = c.map((x) => x.c);
  const price = closes[closes.length - 1]!;
  const e20 = ema(closes, 20);
  const e50 = ema(closes, 50);
  const trend = trendLabel(price, last(e20)!, last(e50)!, e50[e50.length - 2]!);
  const r = last(rsi(closes))!;
  const a = last(atr(c))!;
  const m = macd(closes).filter((x): x is NonNullable<typeof x> => x !== null);
  const mLast = m[m.length - 1]!;
  const bb = last(bollinger(closes))!;
  const volAnnual = realisedVol(closes, TIMEFRAMES[i.timeframe].barsPerYear);
  const { supports, resistances } = supportResistance(c, price, a);
  const momentum = momentumLabel(r);

  const plain: string[] = [];
  plain.push(L.trend(i.asset, i.timeframe, trend));
  if (momentum !== "normal") plain.push(L.momentum(momentum));
  plain.push(L.normalMove(a));
  if (supports[0] !== undefined) plain.push(L.floor(supports[0]));
  if (resistances[0] !== undefined) plain.push(L.ceiling(resistances[0]));

  const report: BrainReport = {
    asset: i.asset,
    timeframe: i.timeframe,
    asOf: i.now.toISOString(),
    price,
    trend,
    rsi: r,
    momentum,
    atr: a,
    volAnnual,
    supports,
    resistances,
    macd: { line: mLast.line, signal: mLast.signal, hist: mLast.hist },
    bollinger: bb,
    plain,
    disclaimer: NOT_A_PROMISE,
    callId: i.callId,
  };

  if (i.market) {
    const hoursToClose = (Date.parse(i.market.closesAt) - i.now.getTime()) / 3_600_000;
    const { p, tiltApplied } = modelYes({
      spot: price,
      strike: i.market.strike,
      hoursToClose,
      volAnnual,
      trend,
      macdHist: m.slice(-4).map((x) => x.hist),
    });
    const e = edges(p, i.market.marketYes);
    report.market = {
      marketId: i.market.marketId,
      strike: i.market.strike,
      closesAt: i.market.closesAt,
      marketYes: i.market.marketYes,
      modelYes: p,
      effectiveYesCost: e.yesCost,
      edgePp: e.yesEdgePp,
      verdict: e.verdict,
      tiltApplied,
    };
    plain.push(L.marketVsChart(odds(i.market.marketYes), odds(p), e.verdict));
    plain.push(CHART_CANT_SEE_NEWS);
  }

  if (i.perps) {
    const direction = i.perps.direction ?? (trend === "sideways" ? undefined : trend);
    if (!direction) {
      report.perps = { direction: "none", stopPrice: 0, takeProfit: 0, liqPrice: 0, maxLossUsd: 0 };
      plain.push(L.noDirection);
    } else {
      const plan = planPerp({ direction, entry: price, atr: a, collateralUsd: i.perps.collateralUsd, leverage: i.perps.leverage });
      report.perps = { direction, stopPrice: plan.stopPrice, takeProfit: plan.takeProfit, liqPrice: plan.liqPrice, maxLossUsd: plan.maxLossUsd };
      plain.push(L.perpStop(plan.stopPrice, plan.maxLossUsd));
    }
  }

  if (i.learn) {
    report.teach = [L.teachTrend, L.teachRsi(r)];
    if (i.market) report.teach.push(L.teachPrice);
  }

  // keep plain to 3–6 lines (§6.5)
  report.plain = plain.slice(0, 6);
  return report;
}

/** Brier score for one call (§6.6). */
export const brier = (p: number, outcome: 0 | 1) => (p - outcome) ** 2;

export type ScoredCall = { modelYes: number; marketYes: number; outcome: 0 | 1 };
export function trackRecord(calls: readonly ScoredCall[]) {
  const n = calls.length;
  const avg = (f: (c: ScoredCall) => number) => (n ? calls.reduce((s, c) => s + f(c), 0) / n : Number.NaN);
  const bins = Array.from({ length: 10 }, (_, b) => ({ from: b / 10, to: (b + 1) / 10, count: 0, hitRate: Number.NaN }));
  const hits = new Array<number>(10).fill(0);
  for (const c of calls) {
    const b = Math.min(9, Math.floor(c.modelYes * 10));
    bins[b]!.count++;
    hits[b]! += c.outcome;
  }
  bins.forEach((bin, b) => (bin.hitRate = bin.count ? hits[b]! / bin.count : Number.NaN));
  const brierModel = avg((c) => brier(c.modelYes, c.outcome));
  const brierMarket = avg((c) => brier(c.marketYes, c.outcome));
  return { calls: n, brierModel, brierMarket, brainBeatsMarket: n > 0 && brierModel < brierMarket, calibration: bins };
}
