/**
 * Periodic YES-odds sampling for open markets (READY.md §2.2).
 * One `fetchLive` batch read per 5-minute keeper tick, zero transactions.
 */
import { and, desc, eq, gt, marketOdds, markets } from "@nana/db";
import type { Deps, Network } from "../deps.js";
import { fetchLive } from "../services/markets.js";

export type OddsPoint = { t: number; yes: number };

export const MAX_HISTORY_POINTS = 300;

export const clampYesPrice = (p: number): number => Math.max(0, Math.min(1, p));

/** Truncate to whole seconds so stored timestamps match unix-second chart points cleanly. */
export const truncateToSecond = (d: Date): Date => new Date(Math.floor(d.getTime() / 1000) * 1000);

/** Pure helper: convert open markets + live map into insertable `market_odds` rows. */
export function buildOddsSamples(
  open: readonly { id: string; marketPda: string }[],
  live: ReadonlyMap<string, { yesPrice: number }>,
  at: Date,
): { marketId: string; at: Date; yesPrice: string }[] {
  const stamp = truncateToSecond(at);
  const rows: { marketId: string; at: Date; yesPrice: string }[] = [];
  for (const m of open) {
    const v = live.get(m.marketPda);
    if (!v || !Number.isFinite(v.yesPrice)) continue;
    rows.push({
      marketId: m.id,
      at: stamp,
      yesPrice: clampYesPrice(v.yesPrice).toFixed(6),
    });
  }
  return rows;
}

/**
 * Pure helper: normalize stored rows into at most `limit` chart points, oldest first,
 * with strictly ascending unix-second timestamps and `yes` in [0, 1].
 */
export function formatHistoryPoints(
  rows: readonly { at: Date; yesPrice: string | number }[],
  limit = MAX_HISTORY_POINTS,
): OddsPoint[] {
  const bySecond = new Map<number, number>();
  const sorted = [...rows].sort((a, b) => a.at.getTime() - b.at.getTime());
  for (const r of sorted) {
    const yes = typeof r.yesPrice === "number" ? r.yesPrice : Number(r.yesPrice);
    if (!Number.isFinite(yes)) continue;
    const t = Math.floor(r.at.getTime() / 1000);
    bySecond.set(t, clampYesPrice(yes));
  }
  const points: OddsPoint[] = [...bySecond.entries()].map(([t, yes]) => ({ t, yes }));
  return points.slice(-Math.max(0, limit));
}

/** Read-only keeper job: one `fetchLive` batch read for all currently open markets on `network`. */
export async function sampleOpenMarketOdds(d: Deps, network: Network = "devnet"): Promise<{ sampled: number; skipped: number }> {
  const now = d.now();
  const open = await d.db
    .select({ id: markets.id, marketPda: markets.marketPda })
    .from(markets)
    .where(and(eq(markets.network, network), eq(markets.status, "open"), gt(markets.closesAt, now)));
  if (!open.length) return { sampled: 0, skipped: 0 };

  const live = await fetchLive(d, network, open.map((m) => m.marketPda));
  const samples = buildOddsSamples(open, live, now);
  if (samples.length) {
    await d.db.insert(marketOdds).values(samples).onConflictDoNothing();
  }
  return { sampled: samples.length, skipped: open.length - samples.length };
}

/** Query the latest `limit` odds points for a market, returned oldest first. */
export async function getMarketOddsHistory(d: Deps, marketId: string, limit = MAX_HISTORY_POINTS): Promise<OddsPoint[]> {
  const cap = Math.max(1, Math.min(limit, MAX_HISTORY_POINTS));
  const rows = await d.db
    .select({ at: marketOdds.at, yesPrice: marketOdds.yesPrice })
    .from(marketOdds)
    .where(eq(marketOdds.marketId, marketId))
    .orderBy(desc(marketOdds.at))
    .limit(cap);
  return formatHistoryPoints(rows, cap);
}
