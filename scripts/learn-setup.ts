/**
 * One-time Learn-mode setup on devnet:
 *  1. Checks Nana's devnet wallets have SOL (fund them at https://faucet.solana.com).
 *  2. Creates Nana's own demo-dollar token (6 decimals; the pm-AMM accepts any collateral mint on devnet)
 *     and saves it as USDC_DEVNET_MINT in apps/server/.env.
 *  3. Mints 10,000,000 demo dollars to the treasury (pays learners) and 200,000 to the market authority (seeds).
 *  4. With --local-markets: creates today's SOL/BTC/ETH ladders in the LOCAL database (for testing).
 *     Production markets are made by the server's keeper (KEEPER_ENABLED=true on Railway).
 * Run: npx tsx --env-file=apps/server/.env scripts/learn-setup.ts [--local-markets]
 */
import { appendFileSync, readFileSync } from "node:fs";
import { Connection, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { createMint, getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";
import { keypairFromEnv } from "@nana/chain";

const rpc = process.env.RPC_DEVNET_URL ?? "https://api.devnet.solana.com";
const conn = new Connection(rpc, "confirmed");
const treasury = keypairFromEnv(process.env.LEARN_TREASURY_KEY!);
const authority = keypairFromEnv(process.env.LEARN_AUTHORITY_KEY!);

const sol = async (k: typeof treasury) => (await conn.getBalance(k.publicKey)) / LAMPORTS_PER_SOL;
const [ts, as] = [await sol(treasury), await sol(authority)];
console.log(`treasury  ${treasury.publicKey.toBase58()}  ${ts} SOL`);
console.log(`authority ${authority.publicKey.toBase58()}  ${as} SOL`);
if (ts < 0.5 || as < 0.5) {
  console.log("\nNeeds devnet SOL first: open https://faucet.solana.com, sign in with GitHub, and send 5 SOL to each address above.");
  process.exit(1);
}

const envText = readFileSync("apps/server/.env", "utf8");
const existing = /^USDC_DEVNET_MINT=(.+)$/m.exec(envText)?.[1];
let mint = existing;
if (!mint) {
  const m = await createMint(conn, treasury, treasury.publicKey, null, 6);
  mint = m.toBase58();
  appendFileSync("apps/server/.env", `${envText.endsWith("\n") ? "" : "\n"}USDC_DEVNET_MINT=${mint}\n`);
  console.log("created Nana demo-dollar mint", mint);
  const { PublicKey } = await import("@solana/web3.js");
  const pk = new PublicKey(mint);
  const tAta = await getOrCreateAssociatedTokenAccount(conn, treasury, pk, treasury.publicKey);
  const aAta = await getOrCreateAssociatedTokenAccount(conn, treasury, pk, authority.publicKey);
  await mintTo(conn, treasury, pk, tAta.address, treasury, 10_000_000n * 1_000_000n);
  await mintTo(conn, treasury, pk, aAta.address, treasury, 200_000n * 1_000_000n);
  console.log("minted 10,000,000 to treasury and 200,000 to authority");
} else console.log("demo-dollar mint already set:", mint);

// The pm-AMM pays half of each 2% fee to its protocol DAO in the market's collateral token, so the DAO needs a
// token account for our demo mint (otherwise swaps fail with Anchor 3012 AccountNotInitialized). Idempotent.
{
  const { PublicKey } = await import("@solana/web3.js");
  const DAO = new PublicKey("4qXyczAr5DuBVaHUwmZT5Xt6hgQ6RwqBYcFGtrv8QEph"); // PROTOCOL_DAO (§2.1)
  const dao = await getOrCreateAssociatedTokenAccount(conn, treasury, new PublicKey(mint), DAO, true);
  console.log("protocol DAO fee account ready:", dao.address.toBase58());
}

console.log(`\nSet on Railway (public value): USDC_DEVNET_MINT=${mint}`);
if (!process.argv.includes("--local-markets")) process.exit(0);
process.env.USDC_DEVNET_MINT = mint;
const { buildDeps } = await import("../apps/server/src/deps.js");
const { createDailyLadders } = await import("../apps/server/src/jobs/ladders.js");
const d = buildDeps();
const res = await createDailyLadders(d, "devnet");
for (const r of res) console.log(r.status.padEnd(8), r.id, r.pda ?? "", r.error ?? "");
process.exit(res.some((r) => r.status === "failed") ? 1 : 0);
