/**
 * Rolling hourly markets (PRD M1, §8): for each coin, "Will SOL be above $72.10 at 15:00 UTC?" with the strike
 * set to the live Pyth price at creation, rounded to a small tick, so every market starts near 50/50.
 *
 * Each market opens about 90 minutes before its close (once the previous one is under 30 minutes from closing),
 * so there is always one market with more than 25 minutes of trading left. Trading stops 5 minutes before close.
 * Idempotent: one market per coin per close (the id has no strike), safe to run every few minutes and on restart.
 */
import type { Asset } from "@nana/config";
import { eq, markets } from "@nana/db";
import type { Deps, Network } from "../deps.js";
import { brainInputs, openPriceMarket, signingClient, spotPrice, ymd, type OpenResult } from "./price-market.js";

const HOUR = 3_600_000;
/** Strike tick in cents: SOL $0.10, ETH $1, BTC $10. */
const TICK_CENTS: Record<Asset, number> = { SOL: 10, ETH: 100, BTC: 1_000 };

/** First whole UTC hour at least `leadMs` away. */
export function nextHourlyClose(now: Date, leadMs = 30 * 60_000): Date {
  const t = new Date(Math.ceil(now.getTime() / HOUR) * HOUR);
  while (t.getTime() - now.getTime() < leadMs) t.setTime(t.getTime() + HOUR);
  return t;
}

/** Spot rounded to the coin's tick, without float dust (72.1, not 72.10000000000001). */
export function hourlyStrike(asset: Asset, spot: number): number {
  const tick = TICK_CENTS[asset];
  return (Math.round((spot * 100) / tick) * tick) / 100;
}

export const hourlyId = (asset: Asset, closesAt: Date, network: Network) =>
  `${asset.toLowerCase()}-1h-${ymd(closesAt)}-${closesAt.toISOString().slice(11, 16).replace(":", "")}${network === "devnet" ? "-learn" : ""}`;

export async function createHourlyMarkets(d: Deps, network: Network, opts: { assets?: readonly Asset[]; closesAt?: Date; seedUsdc?: number } = {}): Promise<OpenResult[]> {
  const closesAt = opts.closesAt ?? nextHourlyClose(d.now());
  const seed = opts.seedUsdc ?? (network === "devnet" ? 200 : d.env.REAL_SEED_USDC_PER_MARKET);
  const out: OpenResult[] = [];
  let client: ReturnType<typeof signingClient> | null = null;

  for (const asset of opts.assets ?? d.env.HOURLY_ASSETS) {
    const id = hourlyId(asset, closesAt, network);
    const [existing] = await d.db.select({ id: markets.id }).from(markets).where(eq(markets.id, id)).limit(1);
    if (existing) {
      out.push({ id, status: "exists" });
      continue;
    }
    try {
      client ??= signingClient(d, network);
      const spot = await spotPrice(d, network, asset);
      const brain = await brainInputs(d, network, asset);
      out.push(await openPriceMarket(d, network, client, { id, asset, strike: hourlyStrike(asset, spot), closesAt, spot, seedUsdc: seed, brain }));
    } catch (err) {
      d.log.error({ id, err: String(err).slice(0, 300) }, "hourly market failed");
      out.push({ id, status: "failed", error: String(err).slice(0, 200) });
    }
  }
  return out;
}
