/**
 * Checks the keys in apps/server/.env against the real services. Prints pass/fail only — never a key.
 * Run: npx tsx scripts/check-env.ts
 */
import { readFileSync } from "node:fs";
import { Connection } from "@solana/web3.js";
import { PMAMM_PROGRAM_ID, PYTH_FEEDS, USDC_DEVNET_MINT, USDC_MAINNET_MINT } from "@nana/config";
import { MARKET_ACCOUNT_SIZE, makeClient, readPythOnchain } from "@nana/chain";
import { confidenceOk, latestPrice, priceAt } from "@nana/brain";

const env = Object.fromEntries(
  readFileSync("apps/server/.env", "utf8")
    .split("\n")
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
) as Record<string, string | undefined>;

const hide = (s: string) => s.replace(/api-key=[^&\s"]+/gi, "api-key=***");
const ok = (k: string, m: string) => console.log("✓", k.padEnd(14), m);
const bad = (k: string, m: string) => console.log("✗", k.padEnd(14), hide(m).slice(0, 200));

for (const [k, url, mint] of [
  ["RPC mainnet", env.RPC_MAINNET_URL, USDC_MAINNET_MINT],
  ["RPC devnet", env.RPC_DEVNET_URL, USDC_DEVNET_MINT],
] as const) {
  if (!url) {
    bad(k, "missing");
    continue;
  }
  try {
    const c = new Connection(url, "confirmed");
    const slot = await c.getSlot();
    const t = Date.now();
    const markets = await makeClient(c, PMAMM_PROGRAM_ID, mint).fetchAllMarkets(MARKET_ACCOUNT_SIZE);
    const sol = await readPythOnchain(c, PYTH_FEEDS.SOL);
    ok(k, `${new URL(url).host} · slot ${slot} · pm-AMM markets ${markets.length} (${Date.now() - t} ms) · Pyth on-chain SOL $${sol.price.toFixed(2)}`);
  } catch (e) {
    bad(k, `${String(e)} ${String((e as { cause?: unknown }).cause ?? "")}`);
  }
}

const key = env.PYTH_API_KEY;
if (!key) bad("Pyth API", "missing (optional: charts fall back to Coinbase)");
else {
  const t = Math.floor(Date.now() / 1000) - 3600;
  for (const [a, id] of Object.entries(PYTH_FEEDS)) {
    try {
      const live = await latestPrice(id, key);
      const past = await priceAt(id, t, key);
      ok(`Pyth ${a}`, `now $${live.price.toFixed(2)} · 1h ago $${past.price.price.toFixed(2)} (${past.price.publishTime - t}s off) · confidence ok: ${confidenceOk(past.price)}`);
    } catch (e) {
      bad(`Pyth ${a}`, `${String(e)} ${String((e as { cause?: unknown }).cause ?? "")}`);
    }
  }
}
