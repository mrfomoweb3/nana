/** Spike 2b: determine the u128 reserve scale by matching SDK estimateSwapOutput to a simulated swap. */
import { createRequire } from "node:module";
import { Connection, PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { PMAMM_PROGRAM_ID, USDC_DEVNET_MINT } from "@nana/config";
import { MARKET_ACCOUNT_SIZE, decayFactor, lEffFromReserves, makeClient, simulateSwapQuote, viewMarket } from "@nana/chain";
const require = createRequire(import.meta.url);
const m = require("@pm-amm/sdk/math");
const conn = new Connection(process.env.RPC_DEVNET_URL ?? "https://api.devnet.solana.com", "confirmed");
const client = makeClient(conn, PMAMM_PROGRAM_ID, USDC_DEVNET_MINT);
const now = Math.floor(Date.now() / 1000);
const all = (await client.fetchAllMarkets(MARKET_ACCOUNT_SIZE)).map((x) => ({ ...x, v: viewMarket(x.publicKey, x.account) }))
  .filter((x) => x.v.collateralMint === USDC_DEVNET_MINT && !x.v.resolved && x.v.endTs > now + 3600 && x.v.reserveYes > 0);
let signer: PublicKey | null = null;
for (const a of [...new Set(all.map((x) => x.v.authority))].slice(0, 15)) {
  const bal = await conn.getTokenAccountBalance(getAssociatedTokenAddressSync(new PublicKey(USDC_DEVNET_MINT), new PublicKey(a), true)).catch(() => null);
  if (bal && Number(bal.value.amount) >= 2_000_000) { signer = new PublicKey(a); break; }
}
if (!signer) throw new Error("no signer");
for (const t of all.slice(0, 3)) {
  const acct = t.account;
  const rawY = BigInt(acct.reserveYes.toString()), rawN = BigInt(acct.reserveNo.toString());
  const q = await simulateSwapQuote({ client, conn, signer, market: t.publicKey, marketAccount: acct, direction: "usdcToYes", amountIn: 1_000_000n });
  if (!q.ok) { console.log(t.v.name, "sim failed", q.errorName); continue; }
  const decay = decayFactor(t.v.endTs, Number(acct.lastAccrualTs.toString()), now);
  for (const [label, div] of [["raw=micro", 1], ["Q64.64 of micro", 2 ** 64], ["Q64.64 → human", 2 ** 64 / 1e6], ["raw=human*1e6/1e6", 1e6]] as const) {
    const y = Number(rawY) / div, n = Number(rawN) / div;
    const L = lEffFromReserves(y, n) * decay;
    // pool reserves after decay keep price; scale reserves by the same factor
    const est = m.estimateSwapOutput(y * decay, n * decay, L, label.includes("human") ? 0.98 : 980_000, "yes");
    const estMicro = label.includes("human") ? est.output * 1e6 : est.output;
    console.log(`${t.v.name.slice(0, 30).padEnd(30)} ${label.padEnd(18)} est=${(estMicro / 1e6).toFixed(6)} sim=${(Number(q.output) / 1e6).toFixed(6)}`);
  }
}
