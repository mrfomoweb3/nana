/**
 * Public market pages (PRD S1): /api/markets (open + recently settled Learn markets) and /api/markets/:id
 * (one market with live odds, rules and, once settled, the proof: Pyth price, publish time, transactions).
 * No sign-in: market specs and results are public. Every string is final copy or a number.
 */
import { Router, type Request as ExpressReq, type Response as ExpressRes } from "express";
import { odds, rulesText, utcShort } from "@nana/copy";
import type { Deps } from "../deps.js";
import { getMarketOddsHistory } from "../jobs/odds.js";
import { fetchLive, getMarketRow, listMarkets, type MarketRow } from "../services/markets.js";
import type { MarketView } from "@nana/chain";

const tx = (sig: string | null, network: string) => (sig ? `https://solscan.io/tx/${sig}?cluster=${network === "devnet" ? "devnet" : "mainnet-beta"}` : null);
const acct = (pda: string, network: string) => `https://solscan.io/account/${pda}?cluster=${network === "devnet" ? "devnet" : "mainnet-beta"}`;

function card(row: MarketRow, live: MarketView | null) {
  return {
    id: row.id,
    question: row.question,
    asset: row.asset,
    strike: row.strike === null ? null : Number(row.strike),
    yes: live ? live.yesPrice : null,
    oddsText: live ? odds(live.yesPrice) : null,
    status: row.status,
    outcome: row.outcome,
    closesAt: row.closesAt.toISOString(),
    closesText: utcShort(row.closesAt),
  };
}

export function marketsRouter(d: Deps): Router {
  const r = Router();

  r.get("/markets", async (_req: ExpressReq, res: ExpressRes) => {
    res.set("Cache-Control", "public, max-age=15");
    try {
      const [open, done] = await Promise.all([listMarkets(d, "devnet", { status: "open", limit: 20 }), listMarkets(d, "devnet", { status: "resolved", limit: 12 })]);
      res.json({ open: open.map((x) => card(x.row, x.live)), resolved: done.map((x) => card(x.row, x.live)) });
    } catch (err) {
      d.log.error({ err: String(err).slice(0, 300) }, "public markets");
      res.status(500).json({ code: "INTERNAL" });
    }
  });

  r.get("/markets/:id/history", async (req: ExpressReq, res: ExpressRes) => {
    res.set("Cache-Control", "public, max-age=30");
    const id = String(req.params.id);
    if (!/^[a-z0-9.-]{3,80}$/.test(id)) return void res.status(404).json({ code: "NOT_FOUND" });
    try {
      const row = await getMarketRow(d, id);
      if (!row) return void res.status(404).json({ code: "NOT_FOUND" });
      const points = await getMarketOddsHistory(d, id);
      res.json({ points });
    } catch (err) {
      d.log.error({ err: String(err).slice(0, 300) }, "public market history");
      res.status(500).json({ code: "INTERNAL" });
    }
  });

  r.get("/markets/:id", async (req: ExpressReq, res: ExpressRes) => {
    res.set("Cache-Control", "public, max-age=15");
    const id = String(req.params.id);
    if (!/^[a-z0-9.-]{3,80}$/.test(id)) return void res.status(404).json({ code: "NOT_FOUND" });
    try {
      const row = await getMarketRow(d, id);
      if (!row) return void res.status(404).json({ code: "NOT_FOUND" });
      const live = (await fetchLive(d, row.network, [row.marketPda])).get(row.marketPda) ?? null;
      const ev = row.evidence as { price?: number; conf?: number; publishTime?: number; url?: string; rawSha256?: string } | null;
      res.json({
        ...card(row, live),
        network: row.network,
        yesMeans: row.yesMeans,
        noMeans: row.noMeans,
        rules: rulesText({ yesMeans: row.yesMeans, noMeans: row.noMeans, sources: row.kind === "price" ? "the Pyth price feed" : row.sources.map((s) => s.name).join(", "), resolveAfter: utcShort(row.resolveAfter) }),
        sources: row.sources,
        liquidity: live ? { reserveYes: live.reserveYes, reserveNo: live.reserveNo } : null,
        chain: { market: acct(row.marketPda, row.network), created: tx(row.createSig, row.network), resolved: tx(row.resolveSig, row.network) },
        proof:
          ev && typeof ev.price === "number" && typeof ev.publishTime === "number"
            ? { price: ev.price, conf: ev.conf ?? null, publishTime: ev.publishTime, publishText: utcShort(new Date(ev.publishTime * 1000)), url: ev.url ?? null, rawSha256: ev.rawSha256 ?? null }
            : null,
      });
    } catch (err) {
      d.log.error({ err: String(err).slice(0, 300) }, "public market");
      res.status(500).json({ code: "INTERNAL" });
    }
  });

  return r;
}
