/**
 * Spike 2 (read-only part): list devnet pm-AMM markets, price them unit-free, and get an exact
 * quote by simulating a $1 buy from an existing mock-USDC holder (sigVerify off, nothing sent).
 * Run: pnpm tsx scripts/spike-pmamm-readonly.ts [devnet|mainnet]
 */
import { Connection, PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { PMAMM_PROGRAM_ID, USDC_DEVNET_MINT, USDC_MAINNET_MINT } from "@nana/config";
import { MARKET_ACCOUNT_SIZE, makeClient, simulateSwapQuote, viewMarket } from "@nana/chain";

const net = (process.argv[2] ?? "devnet") as "devnet" | "mainnet";
const url = net === "devnet" ? process.env.RPC_DEVNET_URL ?? "https://api.devnet.solana.com" : process.env.RPC_MAINNET_URL ?? "https://api.mainnet-beta.solana.com";
const usdc = net === "devnet" ? USDC_DEVNET_MINT : USDC_MAINNET_MINT;
const conn = new Connection(url, "confirmed");
const client = makeClient(conn, PMAMM_PROGRAM_ID, usdc);

const t0 = Date.now();
const all = await client.fetchAllMarkets(MARKET_ACCOUNT_SIZE);
console.log(`[${net}] markets(443): ${all.length} in ${Date.now() - t0}ms`);
const now = Math.floor(Date.now() / 1000);
const views = all.map((m) => ({ v: viewMarket(m.publicKey, m.account), acct: m.account, pk: m.publicKey }));
const usdcMarkets = views.filter((x) => x.v.collateralMint === usdc);
const open = usdcMarkets.filter((x) => !x.v.resolved && x.v.endTs > now && x.v.reserveYes > 0);
console.log(`collateral=${usdc.slice(0, 6)}…: ${usdcMarkets.length}, open+liquid: ${open.length}`);
for (const x of open.slice(0, 5)) console.log(` - ${x.v.name.padEnd(40).slice(0, 40)} yes=${(x.v.yesPrice * 100).toFixed(1)}% ends ${new Date(x.v.endTs * 1000).toISOString()}`);

const target = open[0];
if (!target) { console.log("no open market to quote"); process.exit(0); }
let signer: PublicKey | null = null;
const authorities = [...new Set(usdcMarkets.map((x) => x.v.authority))].slice(0, 15);
for (const a of authorities) {
  const ata = getAssociatedTokenAddressSync(new PublicKey(usdc), new PublicKey(a), true);
  const bal = await conn.getTokenAccountBalance(ata).catch(() => null);
  if (bal && Number(bal.value.amount) >= 2_000_000) { signer = new PublicKey(a); break; }
}
if (!signer) { console.log("no wallet holder found for simulation"); process.exit(0); }
const q = await simulateSwapQuote({ client, conn, signer, market: target.pk, marketAccount: target.acct, direction: "usdcToYes", amountIn: 1_000_000n });
console.log(`simulated $1 → YES on "${target.v.name}":`, q.ok ? `${Number(q.output) / 1e6} YES shares (CU ${q.unitsConsumed})` : q);
if (q.ok) console.log(`implied avg price incl. fee: ${(1 / (Number(q.output) / 1e6)).toFixed(4)} vs pool price ${target.v.yesPrice.toFixed(4)}`);
