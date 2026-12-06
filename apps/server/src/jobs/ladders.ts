/**
 * Daily price ladders (§5.1): for SOL, BTC, ETH create "Will X be above $K at 16:00 UTC?" markets at
 * spot rounded × {0.95, 1.00, 1.05}. Off by default (DAILY_LADDERS): the PRD's hourly markets replace them.
 * Idempotent: one ladder per coin per close.
 */
import type { Asset } from "@nana/config";
import { and, eq, markets } from "@nana/db";
import type { Deps, Network } from "../deps.js";
import { brainInputs, openPriceMarket, signingClient, spotPrice, ymd, type OpenResult } from "./price-market.js";

const STEP: Record<Asset, number> = { SOL: 1, ETH: 25, BTC: 500 };
const DAY = 86_400_000;

/** Next 16:00 UTC that is at least `minHours` away. */
export function nextClose(now: Date, minHours = 12): Date {
  const t = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 16));
  while (t.getTime() - now.getTime() < minHours * 3_600_000) t.setTime(t.getTime() + DAY);
  return t;
}

export type LadderResult = OpenResult;

export async function createDailyLadders(d: Deps, network: Network, opts: { assets?: Asset[]; seedUsdc?: number; closesAt?: Date; multipliers?: number[] } = {}): Promise<LadderResult[]> {
  const client = signingClient(d, network);
  const seed = opts.seedUsdc ?? (network === "devnet" ? 200 : d.env.REAL_SEED_USDC_PER_MARKET);
  const closesAt = opts.closesAt ?? nextClose(d.now());
  const out: LadderResult[] = [];

  for (const asset of opts.assets ?? (["SOL", "BTC", "ETH"] as Asset[])) {
    // One ladder per coin per close. Strikes are recomputed from the live price, so checking ids alone would
    // add a new market every time the price drifted to another rounded strike.
    const [ladder] = await d.db
      .select({ id: markets.id })
      .from(markets)
      .where(and(eq(markets.network, network), eq(markets.asset, asset), eq(markets.closesAt, closesAt)))
      .limit(1);
    if (ladder && !opts.multipliers) {
      out.push({ id: `${asset.toLowerCase()}-ladder-${ymd(closesAt)}`, status: "exists" });
      continue;
    }
    const spot = await spotPrice(d, network, asset);
    const brain = await brainInputs(d, network, asset);
    const strikes = [...new Set((opts.multipliers ?? [0.95, 1, 1.05]).map((m) => Math.round((spot * m) / STEP[asset]) * STEP[asset]))];

    for (const strike of strikes) {
      const id = `${asset.toLowerCase()}-above-${strike}-${ymd(closesAt)}${network === "devnet" ? "-learn" : ""}`;
      const [existing] = await d.db.select({ id: markets.id }).from(markets).where(eq(markets.id, id)).limit(1);
      if (existing) {
        out.push({ id, status: "exists" });
        continue;
      }
      out.push(await openPriceMarket(d, network, client, { id, asset, strike, closesAt, spot, seedUsdc: seed, brain }));
    }
  }
  return out;
}
