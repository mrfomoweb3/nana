/**
 * Shared by the hourly markets (PRD M1) and the daily ladders: open one "Will X be above $K at HH:00 UTC?"
 * market on the pm-AMM with Nana's authority, seeded with Nana's liquidity, opening odds = the brain's chance
 * (clamped 5–95%), and store its spec. Settlement reads the Pyth price at exactly `closesAt` (settle.ts).
 */
import { PYTH_FEEDS, type Asset } from "@nana/config";
import { assertOnchainName, keypairFromEnv, makeSigningClient, readPythOnchain } from "@nana/chain";
import { analyze, fetchExchangeCandles, latestPrice, macd, modelYes } from "@nana/brain";
import { markets } from "@nana/db";
import type { Deps, Network } from "../deps.js";

export type OpenResult = { id: string; status: "created" | "exists" | "failed"; pda?: string; sig?: string; error?: string };

/** "$72.10" when the strike has cents, "$89,350" when it doesn't. */
export const strikeUsd = (n: number) =>
  `$${n.toLocaleString("en-US", Number.isInteger(n) ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const ymd = (d: Date) => d.toISOString().slice(0, 10).replaceAll("-", "");
export const dayName = (d: Date) =>
  new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(d).replace(",", "");
export const hhmm = (d: Date) => d.toISOString().slice(11, 16);

export async function spotPrice(d: Deps, network: Network, asset: Asset): Promise<number> {
  if (d.env.PYTH_API_KEY) return (await latestPrice(PYTH_FEEDS[asset], d.env.PYTH_API_KEY)).price;
  return (await readPythOnchain(d.conn[network], PYTH_FEEDS[asset])).price;
}

export function signingClient(d: Deps, network: Network) {
  const keyEnv = network === "devnet" ? d.env.LEARN_AUTHORITY_KEY : d.env.REAL_AUTHORITY_KEY;
  if (!keyEnv) throw new Error(`${network === "devnet" ? "LEARN" : "REAL"}_AUTHORITY_KEY is not set`);
  return makeSigningClient(d.conn[network], keypairFromEnv(keyEnv), d.env.PMAMM_PROGRAM_ID, d.usdcMint[network]);
}

type BrainInputs = { volAnnual: number; trend: "up" | "down" | "sideways"; macdHist: number[] } | null;

/**
 * What the brain needs to price opening odds for one coin; computed once per coin per run.
 * null when candles can't be fetched: the market then opens at 50/50, which is right for a strike set at spot.
 */
export async function brainInputs(d: Deps, network: Network, asset: Asset): Promise<BrainInputs> {
  const now = d.now();
  let candles;
  try {
    candles = await fetchExchangeCandles(asset, "1h", { now: now.getTime() });
  } catch (err) {
    d.log.warn({ asset, err: String(err).slice(0, 200) }, "no candles: opening at 50/50");
    return null;
  }
  const report = analyze({ asset, timeframe: "1h", candles, now, callId: "market-open", learn: network === "devnet" });
  const hist = macd(candles.map((c) => c.c))
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .slice(-4)
    .map((x) => x.hist);
  return { volAnnual: report.volAnnual, trend: report.trend, macdHist: hist };
}

export async function openPriceMarket(
  d: Deps,
  network: Network,
  client: ReturnType<typeof signingClient>,
  a: { id: string; asset: Asset; strike: number; closesAt: Date; spot: number; seedUsdc: number; brain: Awaited<ReturnType<typeof brainInputs>> },
): Promise<OpenResult> {
  const now = d.now();
  const hours = (a.closesAt.getTime() - now.getTime()) / 3_600_000;
  const p = a.brain ? modelYes({ spot: a.spot, strike: a.strike, hoursToClose: hours, volAnnual: a.brain.volAnnual, trend: a.brain.trend, macdHist: a.brain.macdHist }).p : 0.5;
  const initialPriceBps = Math.min(9500, Math.max(500, Math.round(p * 10_000)));
  const onchainName = `${a.asset}>${a.strike} @${a.closesAt.toISOString().slice(0, 16)}Z`;
  const when = `${hhmm(a.closesAt)} UTC on ${dayName(a.closesAt)}`;
  try {
    assertOnchainName(onchainName);
    const r = await client.send.createMarket({
      name: onchainName,
      durationSecs: Math.round((a.closesAt.getTime() - now.getTime()) / 1000),
      initialPriceBps,
      depositUsdc: a.seedUsdc,
    });
    await d.db.insert(markets).values({
      id: a.id,
      network,
      kind: "price",
      category: "crypto",
      question: `Will ${a.asset} be above ${strikeUsd(a.strike)} at ${when}?`,
      onchainName,
      yesMeans: `the Pyth ${a.asset}/USD price at ${when} is above ${strikeUsd(a.strike)}`,
      noMeans: `it is ${strikeUsd(a.strike)} or lower`,
      closesAt: a.closesAt,
      resolveAfter: new Date(a.closesAt.getTime() + 60_000),
      pythFeedId: PYTH_FEEDS[a.asset],
      asset: a.asset,
      strike: String(a.strike),
      comparator: ">",
      sources: [{ name: `Pyth ${a.asset}/USD`, url: `https://www.pyth.network/price-feeds/crypto-${a.asset.toLowerCase()}-usd` }],
      marketPda: r.marketPda,
      marketId: BigInt(r.marketId),
      createSig: r.signature,
      seedUsdc: BigInt(a.seedUsdc) * 1_000_000n,
    });
    d.log.info({ id: a.id, pda: r.marketPda, initialPriceBps }, "market created");
    return { id: a.id, status: "created", pda: r.marketPda, sig: r.signature };
  } catch (err) {
    d.log.error({ id: a.id, err: String(err).slice(0, 300) }, "market create failed");
    return { id: a.id, status: "failed", error: String(err).slice(0, 200) };
  }
}
