import { randomUUID } from "node:crypto";
import { z } from "zod";
import { analyze, ChartLateError, ema, fetchExchangeCandles, trackRecord, type BrainReport, type Candle, type Timeframe } from "@nana/brain";
import { NO_CHART_FOR_EVENT, NOT_A_PROMISE } from "@nana/copy";
import { brainCalls } from "@nana/db";
import { and, desc, isNotNull } from "@nana/db";
import type { Deps } from "../../deps.js";
import { fetchLive, getMarketRow } from "../../services/markets.js";
import { defineTool } from "../define.js";
import { fail, ok } from "../result.js";

/** 60 s candle cache per (asset, timeframe) (§6.1). In-process; swap for Redis when running >1 instance. */
const cache = new Map<string, { at: number; candles: Candle[] }>();
export async function candlesFor(d: Deps, asset: "SOL" | "BTC" | "ETH", tf: Timeframe): Promise<Candle[]> {
  const k = `${asset}:${tf}`;
  const hit = cache.get(k);
  if (hit && Date.now() - hit.at < 60_000) return hit.candles;
  // Pyth's TradingView candle route returns 404 (checked Dec 2, with a key), so candles come from
  // Coinbase's public API. Pyth (API key) is used for live prices and settlement.
  const candles = await fetchExchangeCandles(asset, tf, { now: d.now().getTime() });
  cache.set(k, { at: Date.now(), candles });
  return candles;
}

/** Bars the chart card gets (Coinbase returns up to 300). */
const CARD_BARS = 300;
const round = (n: number) => (Number.isFinite(n) ? Math.round(n * 1e4) / 1e4 : null);

export type ChartMarket = { id: string; question: string; strike: number; closesAt: string; yes: number };

/**
 * Everything the interactive chart card draws: candles (time in seconds), EMA 20/50, the brain's floors and
 * ceilings, 24 h change, and the market's strike line when there is one. Same shape for analyze_chart and chart_view.
 */
export function chartPayload(asset: "SOL" | "BTC" | "ETH", tf: Timeframe, candles: Candle[], report: Pick<BrainReport, "trend" | "rsi" | "supports" | "resistances">, market?: ChartMarket) {
  const bars = candles.slice(-CARD_BARS);
  const closes = candles.map((c) => c.c);
  const cut = candles.length - bars.length;
  const e20 = ema(closes, 20).slice(cut).map(round);
  const e50 = ema(closes, 50).slice(cut).map(round);
  const last = bars[bars.length - 1]!;
  const dayAgo = [...candles].reverse().find((c) => c.t <= last.t - 86_400) ?? candles[0]!;
  return {
    asset,
    timeframe: tf,
    candles: bars.map((c) => ({ t: c.t, o: c.o, h: c.h, l: c.l, c: c.c, v: c.v })),
    ema20: e20,
    ema50: e50,
    price: last.c,
    change24h: dayAgo.c ? (last.c - dayAgo.c) / dayAgo.c : 0,
    trend: report.trend,
    rsi: Math.round(report.rsi),
    supports: report.supports.slice(0, 2),
    resistances: report.resistances.slice(0, 2),
    source: "Coinbase",
    // TradingView symbol for the same Coinbase pair. VERIFY https://www.tradingview.com/chart/?symbol=COINBASE%3ASOLUSD
    tradingView: `https://www.tradingview.com/chart/?symbol=${encodeURIComponent(`COINBASE:${asset}USD`)}`,
    ...(market ? { market } : {}),
  };
}

/** In-chat chart card only (MCP Apps visibility ["app"]): redraw for another timeframe, or refresh live. No brain call is logged. */
export const chartViewTool = defineTool({
  name: "chart_view",
  title: "Chart data",
  description: "Used by the chart card to switch timeframe and refresh prices. Not for the assistant: use analyze_chart.",
  kind: "read",
  appOnly: true,
  input: z.object({
    asset: z.enum(["SOL", "BTC", "ETH"]),
    timeframe: z.enum(["1h", "4h", "1d"]),
    market_id: z.string().min(1).max(80).optional(),
  }),
  async run(a, { d, s }) {
    let market: ChartMarket | undefined;
    if (a.market_id) {
      const row = await getMarketRow(d, a.market_id);
      if (row && !(s.type === "learner_child" && row.network !== "devnet") && row.kind === "price" && row.asset === a.asset && row.strike !== null) {
        const live = (await fetchLive(d, row.network, [row.marketPda])).get(row.marketPda);
        market = { id: row.id, question: row.question, strike: Number(row.strike), closesAt: row.closesAt.toISOString(), yes: live?.yesPrice ?? 0.5 };
      }
    }
    let candles: Candle[];
    try {
      candles = await candlesFor(d, a.asset, a.timeframe);
    } catch (err) {
      if (err instanceof ChartLateError) return fail("learn", "CHART_LATE");
      throw err;
    }
    const report = analyze({ asset: a.asset, timeframe: a.timeframe, candles, now: d.now(), callId: "chart-view", learn: true });
    return ok("learn", [`${a.asset} ${a.timeframe} chart updated.`], { chart: chartPayload(a.asset, a.timeframe, candles, report, market) });
  },
});

export const analyzeChartTool = defineTool({
  name: "analyze_chart",
  title: "Read the chart",
  description:
    "Show a live, interactive chart (TradingView charting: candles, volume, EMA 20/50, floors and ceilings; with a market_id also the market's YES strike line) and Nana's chart brain read: trend, RSI, normal move size. Use it whenever the person asks for a chart or how a coin is moving. With a market_id it compares the chart's chance with the market price. Use its numbers exactly. It is a guide, not a promise.",
  kind: "read",
  widget: "chart-card",
  input: z.object({
    asset: z.enum(["SOL", "BTC", "ETH"]).describe("Which coin"),
    timeframe: z.enum(["1h", "4h", "1d"]).optional().describe("Candle size; default 1h"),
    market_id: z.string().min(1).max(80).optional().describe("Optional price market to compare with"),
    perps_direction: z.enum(["up", "down"]).optional().describe("Optional: plan a simple perp in this direction"),
  }),
  async run(a, { d, s }) {
    // banner follows the market's network; plain chart reads show Learn
    let mode: "learn" | "real" = "learn";
    const tf = a.timeframe ?? "1h";
    let market: { marketId: string; strike: number; closesAt: string; marketYes: number } | undefined;
    let question = "";
    if (a.market_id) {
      const row = await getMarketRow(d, a.market_id);
      if (!row || (s.type === "learner_child" && row.network !== "devnet")) return fail(mode, "NOT_FOUND");
      mode = row.network === "mainnet" ? "real" : "learn";
      if (row.kind !== "price" || row.asset !== a.asset || row.strike === null) {
        return ok(mode, [NO_CHART_FOR_EVENT], { market: { id: row.id, question: row.question }, noChart: true });
      }
      const live = (await fetchLive(d, row.network, [row.marketPda])).get(row.marketPda);
      if (!live) return fail(mode, "RPC_BUSY");
      market = { marketId: row.id, strike: Number(row.strike), closesAt: row.closesAt.toISOString(), marketYes: live.yesPrice };
      question = row.question;
    }
    let candles: Candle[];
    try {
      candles = await candlesFor(d, a.asset, tf);
    } catch (err) {
      if (err instanceof ChartLateError) return fail(mode, "CHART_LATE");
      throw err;
    }
    const callId = randomUUID();
    const report = analyze({
      asset: a.asset,
      timeframe: tf,
      candles,
      now: d.now(),
      callId,
      learn: s.type === "learner_child" || s.realGateAt === null,
      ...(market ? { market } : {}),
      ...(a.perps_direction ? { perps: { direction: a.perps_direction, collateralUsd: 10, leverage: 1.5 } } : {}),
    });
    await d.db.insert(brainCalls).values({
      id: callId,
      userId: s.userId,
      asset: a.asset,
      timeframe: tf,
      marketId: market?.marketId ?? null,
      modelYes: report.market ? String(report.market.modelYes) : null,
      marketYes: report.market ? String(report.market.marketYes) : null,
      report,
    });
    const lines = [...report.plain, ...(report.teach ?? []), NOT_A_PROMISE];
    const chart = chartPayload(a.asset, tf, candles, report, market ? { id: market.marketId, question, strike: market.strike, closesAt: market.closesAt, yes: market.marketYes } : undefined);
    return ok(mode, lines, { report, chart });
  },
});

export const brainRecordTool = defineTool({
  name: "get_brain_track_record",
  title: "Brain track record",
  description: "How well Nana's chart brain has done on settled markets, compared with the market's own odds (Brier score; lower is better).",
  kind: "read",
  widget: "chart-card",
  input: z.object({}),
  async run(_a, { d }) {
    const rows = await d.db
      .select({ modelYes: brainCalls.modelYes, marketYes: brainCalls.marketYes, outcome: brainCalls.outcome })
      .from(brainCalls)
      .where(and(isNotNull(brainCalls.outcome), isNotNull(brainCalls.modelYes), isNotNull(brainCalls.marketYes)))
      .orderBy(desc(brainCalls.createdAt))
      .limit(5000);
    const t = trackRecord(rows.map((r) => ({ modelYes: Number(r.modelYes), marketYes: Number(r.marketYes), outcome: Number(r.outcome) === 1 ? 1 : 0 })));
    const lines =
      t.calls === 0
        ? ["No settled calls yet. The record starts when the first markets settle."]
        : [
            `${t.calls} settled calls.`,
            `Brain score ${t.brierModel.toFixed(3)}, market score ${t.brierMarket.toFixed(3)}. Lower is better.`,
            t.brainBeatsMarket ? "So far the brain has done better than the market." : "So far the market has done better than the brain.",
          ];
    return ok("learn", lines, { record: t, view: "record" });
  },
});
