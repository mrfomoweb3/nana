import { z } from "zod";
import { odds, rulesText, SETTLER_HONESTY } from "@nana/copy";
import { resolveMode } from "@nana/core";
import { networkFor } from "../../deps.js";
import { getMarketRow, listMarkets, fetchLive, summarize } from "../../services/markets.js";
import { defineTool, modeArg, type ToolCtx } from "../define.js";
import { fail, ok } from "../result.js";

/** Read tools may show either catalogue; a child is always Learn. Real catalogue is public data, no gate needed to read. */
function readMode(requested: "learn" | "real" | undefined, { s, d }: ToolCtx): "learn" | "real" {
  if (s.type === "learner_child") return "learn";
  const r = resolveMode(s, requested, { geoBlocked: d.env.GEO_BLOCKED_COUNTRIES, realEnabled: d.env.FEATURE_REAL_MODE, now: d.now() });
  return r.ok ? r.mode : requested === "real" && s.type !== "guest" ? "real" : "learn";
}

export const listMarketsTool = defineTool({
  name: "list_markets",
  title: "List markets",
  description: "List Nana's prediction markets: hourly \"Will SOL/BTC/ETH be above $X at HH:00 UTC?\" markets with live odds. Learn mode = demo money on Solana devnet.",
  kind: "read",
  widget: "market-card",
  input: z.object({
    mode: modeArg.optional().describe("Which catalogue to show; default learn"),
    asset: z.enum(["SOL", "BTC", "ETH"]).optional().describe("Only this coin's markets"),
    category: z.enum(["crypto", "sports", "news", "culture", "all"]).optional().describe("Filter by topic; default all"),
    status: z.enum(["open", "closing_soon", "resolved"]).optional().describe("open (default), closing_soon (next 6 hours) or resolved"),
    limit: z.number().int().min(1).max(20).optional().describe("How many to show, 1–20; default 10"),
  }),
  async run(a, ctx) {
    const mode = readMode(a.mode, ctx);
    const items = await listMarkets(ctx.d, networkFor(mode), { category: a.category ?? "all", ...(a.asset ? { asset: a.asset } : {}), status: a.status ?? "open", limit: a.limit ?? 10 });
    const markets = items.map((x) => summarize(x.row, x.live));
    const lines = markets.length
      ? markets.map((m) => `• ${m.question} — YES ${m.yesPct === null ? "?" : `${m.yesPct}%`} · ends ${m.closesAt.slice(0, 16).replace("T", " ")} UTC [${m.id}]`)
      : ["No markets match right now."];
    return ok(mode, lines, { markets });
  },
});

export const getMarketTool = defineTool({
  name: "get_market",
  title: "Market details",
  description: "Show one market: the question, odds, rules, how it settles, and evidence once settled.",
  kind: "read",
  widget: "market-card",
  input: z.object({
    market_id: z.string().min(1).max(80).describe("Nana market id from list_markets"),
    mode: modeArg.optional().describe("learn or real; default learn"),
  }),
  async run(a, ctx) {
    const mode = readMode(a.mode, ctx);
    const row = await getMarketRow(ctx.d, a.market_id);
    if (!row || row.network !== networkFor(mode)) return fail(mode, "NOT_FOUND");
    const live = (await fetchLive(ctx.d, row.network, [row.marketPda])).get(row.marketPda) ?? null;
    const sources = row.kind === "price" ? "the Pyth price feed" : row.sources.map((x) => x.name).join(", ");
    const rules = rulesText({ yesMeans: row.yesMeans, noMeans: row.noMeans, sources, resolveAfter: row.resolveAfter.toISOString().slice(0, 16).replace("T", " ") + " UTC" });
    const lines = [row.question, live ? `The market says ${odds(live.yesPrice)} for YES.` : "Live odds are not available right now.", rules, SETTLER_HONESTY];
    if (row.status === "resolved" && row.outcome) lines.push(`Result: ${row.outcome.toUpperCase()} won.`);
    return ok(mode, lines, {
      market: { ...summarize(row, live), rules, yesMeans: row.yesMeans, noMeans: row.noMeans, sources: row.sources, marketPda: row.marketPda, network: row.network, outcome: row.outcome, evidence: row.evidence, resolveSig: row.resolveSig },
      liquidity: live ? { reserveYes: live.reserveYes, reserveNo: live.reserveNo } : null,
    });
  },
});
