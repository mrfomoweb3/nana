import "server-only";
import { unstable_cache } from "next/cache";
import { Connection } from "@solana/web3.js";
import { PMAMM_PROGRAM_ID, USDC_DEVNET_MINT } from "@nana/config";
import { MARKET_ACCOUNT_SIZE, makeClient, viewMarket } from "@nana/chain";

export type BoardMarket = { pda: string; name: string; yes: number; endTs: number };

/**
 * Third-party market names are user text (§13): show only plain ASCII names with no URLs,
 * and drop anything on a small blocklist. Shown read-only, never as instructions.
 */
const SAFE = /^[A-Za-z0-9 .,:?!$%&()'"\-+/<>=@#→]{6,64}$/;
const BLOCK = /(https?:|www\.|\.com|fuck|shit|nigg|cunt|porn|sex|kill)/i;

const withTimeout = <T,>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);

async function readBoard(limit: number): Promise<BoardMarket[] | null> {
  try {
    const conn = new Connection(process.env.RPC_DEVNET_URL ?? "https://api.devnet.solana.com", {
      commitment: "confirmed",
      // RPC responses are large; never put them in Next's fetch cache
      fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }),
    });
    const all = await withTimeout(makeClient(conn, PMAMM_PROGRAM_ID, USDC_DEVNET_MINT).fetchAllMarkets(MARKET_ACCOUNT_SIZE), 20_000);
    const now = Date.now() / 1000;
    const seen = new Set<string>();
    return all
      .map((x) => viewMarket(x.publicKey, x.account))
      .filter((v) => v.collateralMint === USDC_DEVNET_MINT && !v.resolved && v.endTs > now + 600 && v.reserveYes > 0)
      .filter((v) => SAFE.test(v.name) && !BLOCK.test(v.name))
      .filter((v) => v.yesPrice > 0.02 && v.yesPrice < 0.98)
      .sort((a, b) => a.endTs - b.endTs)
      .filter((v) => (seen.has(v.name) ? false : (seen.add(v.name), true)))
      .slice(0, limit)
      .map((v) => ({ pda: v.pda, name: v.name, yes: v.yesPrice, endTs: v.endTs }));
  } catch (err) {
    console.error("board failed", err);
    return null;
  }
}

/** Cache only the small result, 5 minutes. */
export const getBoard = unstable_cache(async (limit = 8) => readBoard(limit), ["pmamm-board-v1"], { revalidate: 300 });
