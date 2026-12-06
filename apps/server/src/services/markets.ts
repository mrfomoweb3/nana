/** Market catalogue: specs from our DB (never user text), live odds from chain (§5, §8). */
import { PublicKey } from "@solana/web3.js";
import { LIMITS } from "@nana/config";
import { and, asc, desc, eq, gt, inArray, lte } from "@nana/db";
import { markets } from "@nana/db";
import { viewMarket, type MarketAccount, type MarketView } from "@nana/chain";
import type { Deps, Network } from "../deps.js";

export type MarketRow = typeof markets.$inferSelect;
export type Category = MarketRow["category"];

export type MarketSummary = {
  id: string;
  question: string;
  category: Category;
  yesPct: number | null;
  closesAt: string;
  settlesBy: string;
  status: MarketRow["status"];
  kind: MarketRow["kind"];
};

export type ListFilter = { category?: Category | "all"; asset?: "SOL" | "BTC" | "ETH"; status?: "open" | "closing_soon" | "resolved"; limit?: number };

export async function listMarkets(d: Deps, network: Network, f: ListFilter): Promise<{ row: MarketRow; live: MarketView | null }[]> {
  const now = d.now();
  const conds = [eq(markets.network, network)];
  if (f.category && f.category !== "all") conds.push(eq(markets.category, f.category));
  if (f.asset) conds.push(eq(markets.asset, f.asset));
  if (f.status === "resolved") conds.push(eq(markets.status, "resolved"));
  else {
    // "open" = still tradable: trading stops 5 minutes before close.
    conds.push(eq(markets.status, "open"), gt(markets.closesAt, new Date(now.getTime() + LIMITS.tradeCutoffMs)));
    if (f.status === "closing_soon") conds.push(lte(markets.closesAt, new Date(now.getTime() + 6 * 3600_000)));
  }
  const rows = await d.db
    .select()
    .from(markets)
    .where(and(...conds))
    .orderBy(f.status === "resolved" ? desc(markets.closesAt) : asc(markets.closesAt))
    .limit(Math.min(f.limit ?? 10, 20));
  const live = await fetchLive(d, network, rows.map((r) => r.marketPda));
  return rows.map((row) => ({ row, live: live.get(row.marketPda) ?? null }));
}

export async function getMarketRow(d: Deps, id: string): Promise<MarketRow | null> {
  const [row] = await d.db.select().from(markets).where(eq(markets.id, id)).limit(1);
  return row ?? null;
}

export async function getMarketRows(d: Deps, ids: string[]): Promise<MarketRow[]> {
  if (!ids.length) return [];
  return d.db.select().from(markets).where(inArray(markets.id, ids));
}

/** Batch-read market accounts (one getMultipleAccounts per 100). Missing/failed → absent from map. */
export async function fetchLive(d: Deps, network: Network, pdas: string[]): Promise<Map<string, MarketView>> {
  const out = new Map<string, MarketView>();
  if (!pdas.length) return out;
  const program = d.pm[network].program;
  for (let i = 0; i < pdas.length; i += 100) {
    const chunk = pdas.slice(i, i + 100).map((p) => new PublicKey(p));
    try {
      const accts = (await program.account.market.fetchMultiple(chunk)) as (MarketAccount | null)[];
      accts.forEach((a, j) => {
        if (a) out.set(chunk[j]!.toBase58(), viewMarket(chunk[j]!, a));
      });
    } catch (err) {
      d.log.warn({ err: String(err), network }, "market fetch failed");
    }
  }
  return out;
}

export function summarize(row: MarketRow, live: MarketView | null): MarketSummary {
  return {
    id: row.id,
    question: row.question,
    category: row.category,
    yesPct: live ? Math.round(live.yesPrice * 1000) / 10 : null,
    closesAt: row.closesAt.toISOString(),
    settlesBy: row.kind === "price" ? "Pyth price feed (automatic)" : row.sources[0]?.name ?? "Nana",
    status: row.status,
    kind: row.kind,
  };
}
