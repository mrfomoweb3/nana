/**
 * Daily price ladders (§5.1): for SOL, BTC, ETH create "Will X be above $K at 16:00 UTC?" markets at
 * spot rounded × {0.95, 1.00, 1.05}. Opening odds = the brain's model chance, clamped 5–95%.
 * Idempotent: a market whose id already exists is skipped. The keeper runs this daily; scripts can run it once.
 */
import { PublicKey } from "@solana/web3.js";
import { PYTH_FEEDS, type Asset } from "@nana/config";
import { assertOnchainName, keypairFromEnv, makeSigningClient, readPythOnchain } from "@nana/chain";
import { analyze, fetchExchangeCandles, latestPrice, macd, modelYes } from "@nana/brain";
import { and, eq, markets } from "@nana/db";
import type { Deps, Network } from "../deps.js";

const STEP: Record<Asset, number> = { SOL: 1, ETH: 25, BTC: 500 };
const DAY = 86_400_000;

/** Next 16:00 UTC that is at least `minHours` away. */
export function nextClose(now: Date, minHours = 12): Date {
  const t = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 16));
  while (t.getTime() - now.getTime() < minHours * 3_600_000) t.setTime(t.getTime() + DAY);
  return t;
}

const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
const ymd = (d: Date) => d.toISOString().slice(0, 10).replaceAll("-", "");
const day = (d: Date) => new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(d).replace(",", "");

async function spotPrice(d: Deps, network: Network, asset: Asset): Promise<number> {
  if (d.env.PYTH_API_KEY) return (await latestPrice(PYTH_FEEDS[asset], d.env.PYTH_API_KEY)).price;
  return (await readPythOnchain(d.conn[network], PYTH_FEEDS[asset])).price;
}

export type LadderResult = { id: string; status: "created" | "exists" | "failed"; pda?: string; sig?: string; error?: string };

export async function createDailyLadders(d: Deps, network: Network, opts: { assets?: Asset[]; seedUsdc?: number; closesAt?: Date; multipliers?: number[] } = {}): Promise<LadderResult[]> {
  const keyEnv = network === "devnet" ? d.env.LEARN_AUTHORITY_KEY : d.env.REAL_AUTHORITY_KEY;
  if (!keyEnv) throw new Error(`${network === "devnet" ? "LEARN" : "REAL"}_AUTHORITY_KEY is not set`);
  const authority = keypairFromEnv(keyEnv);
  const client = makeSigningClient(d.conn[network], authority, d.env.PMAMM_PROGRAM_ID, d.usdcMint[network]);
  const seed = opts.seedUsdc ?? (network === "devnet" ? 200 : d.env.REAL_SEED_USDC_PER_MARKET);
  const now = d.now();
  const closesAt = opts.closesAt ?? nextClose(now);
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
    const candles = await fetchExchangeCandles(asset, "1h", { now: now.getTime() });
    const report = analyze({ asset, timeframe: "1h", candles, now, callId: "ladder", learn: network === "devnet" });
    const hist = macd(candles.map((c) => c.c)).filter((x): x is NonNullable<typeof x> => x !== null).slice(-4).map((x) => x.hist);
    const hours = (closesAt.getTime() - now.getTime()) / 3_600_000;
    const strikes = [...new Set((opts.multipliers ?? [0.95, 1, 1.05]).map((m) => Math.round((spot * m) / STEP[asset]) * STEP[asset]))];

    for (const strike of strikes) {
      const id = `${asset.toLowerCase()}-above-${strike}-${ymd(closesAt)}${network === "devnet" ? "-learn" : ""}`;
      const [existing] = await d.db.select({ id: markets.id }).from(markets).where(eq(markets.id, id)).limit(1);
      if (existing) {
        out.push({ id, status: "exists" });
        continue;
      }
      const p = modelYes({ spot, strike, hoursToClose: hours, volAnnual: report.volAnnual, trend: report.trend, macdHist: hist }).p;
      const initialPriceBps = Math.min(9500, Math.max(500, Math.round(p * 10_000)));
      const onchainName = `${asset}>${strike} @${closesAt.toISOString().slice(0, 16)}Z`;
      try {
        assertOnchainName(onchainName);
        const r = await client.send.createMarket({
          name: onchainName,
          durationSecs: Math.round((closesAt.getTime() - now.getTime()) / 1000),
          initialPriceBps,
          depositUsdc: seed,
        });
        await d.db.insert(markets).values({
          id,
          network,
          kind: "price",
          category: "crypto",
          question: `Will ${asset} be above ${usd(strike)} at 16:00 UTC on ${day(closesAt)}?`,
          onchainName,
          yesMeans: `the Pyth ${asset}/USD price at 16:00 UTC on ${day(closesAt)} is above ${usd(strike)}`,
          noMeans: `it is ${usd(strike)} or lower`,
          closesAt,
          resolveAfter: new Date(closesAt.getTime() + 60_000),
          pythFeedId: PYTH_FEEDS[asset],
          asset,
          strike: String(strike),
          comparator: ">",
          sources: [{ name: `Pyth ${asset}/USD`, url: `https://www.pyth.network/price-feeds/crypto-${asset.toLowerCase()}-usd` }],
          marketPda: r.marketPda,
          marketId: BigInt(r.marketId),
          createSig: r.signature,
          seedUsdc: BigInt(seed) * 1_000_000n,
        });
        new PublicKey(r.marketPda); // sanity
        d.log.info({ id, pda: r.marketPda, initialPriceBps }, "market created");
        out.push({ id, status: "created", pda: r.marketPda, sig: r.signature });
      } catch (err) {
        d.log.error({ id, err: String(err) }, "market create failed");
        out.push({ id, status: "failed", error: String(err).slice(0, 200) });
      }
    }
  }
  return out;
}
