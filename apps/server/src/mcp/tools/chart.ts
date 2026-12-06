import { randomUUID } from "node:crypto";
import { z } from "zod";
import { analyze, ChartLateError, fetchExchangeCandles, trackRecord, type Candle, type Timeframe } from "@nana/brain";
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

export const analyzeChartTool = defineTool({
  name: "analyze_chart",
  title: "Read the chart",
  description:
    "Nana's chart brain: trend, RSI, normal move size, floors and ceilings, computed in code from live market prices. With a market_id it compares the chart's chance with the market price. Use its numbers exactly. It is a guide, not a promise.",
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
    // chart-card draws the last 120 candles; send only what the view needs
    return ok(mode, lines, { report, candles: candles.slice(-120) });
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
