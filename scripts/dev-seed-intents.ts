/**
 * Local dev only: create one approval intent per page state on devnet, so /approve/[id] can be checked.
 * The quote is a REAL simulated swap on the dev-live-1 market (never invented).
 * Run: DATABASE_URL=postgres://localhost:5432/nana_dev pnpm tsx scripts/dev-seed-intents.ts
 */
import { randomBytes, randomUUID } from "node:crypto";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { PMAMM_PROGRAM_ID, USDC_DEVNET_MINT } from "@nana/config";
import { makeClient, simulateSwapQuote, viewMarket, type MarketAccount } from "@nana/chain";
import { applySlippage, encodePredictionParams, encodePredictionQuote, swapFee } from "@nana/core";
import { createDb, eq, intents, like, markets } from "@nana/db";

const ADULT = "11111111-1111-4111-8111-111111111111";
const AMOUNT = 5_000_000n; // $5
const WEB = process.env.WEB_URL ?? "http://localhost:3000";

const { db, client } = createDb(process.env.DATABASE_URL ?? "postgres://localhost:5432/nana_dev");
const [m] = await db.select().from(markets).where(eq(markets.id, "dev-live-1"));
if (!m) throw new Error("run scripts/dev-seed-live-market.ts first");

const conn = new Connection(process.env.RPC_DEVNET_URL ?? "https://api.devnet.solana.com", "confirmed");
const pm = makeClient(conn, PMAMM_PROGRAM_ID, USDC_DEVNET_MINT);
const pda = new PublicKey(m.marketPda);
const acct = (await pm.program.account.market.fetch(pda)) as MarketAccount;
const view = viewMarket(pda, acct);

// Simulation signer: any market authority holding ≥ $5 devnet USDC (sigVerify is off; no key used).
const all = await pm.fetchAllMarkets(443);
let signer: PublicKey | null = null;
for (const a of [view.authority, ...new Set(all.map((x) => x.account.authority.toBase58()))].slice(0, 25)) {
  const bal = await conn.getTokenAccountBalance(getAssociatedTokenAddressSync(new PublicKey(USDC_DEVNET_MINT), new PublicKey(a), true)).catch(() => null);
  if (bal && BigInt(bal.value.amount) >= AMOUNT) {
    signer = new PublicKey(a);
    break;
  }
}
if (!signer) throw new Error("no devnet signer with USDC found for the simulation");

const q = await simulateSwapQuote({ client: pm, conn, signer, market: pda, marketAccount: acct, direction: "usdcToYes", amountIn: AMOUNT });
if (!q.ok) throw new Error(`simulation failed: ${q.error}`);
const quote = encodePredictionQuote({ fee: swapFee(AMOUNT), expectedOut: q.output, avgPrice: Number(AMOUNT) / Number(q.output), poolPrice: view.yesPrice });
const params = encodePredictionParams({ marketId: m.id, side: "yes", amountIn: AMOUNT });
const minOutput = applySlippage(q.output, 150);

// A real, successful devnet swap on this market, to show the "done" state with a working Solscan link.
const sigs = await conn.getSignaturesForAddress(pda, { limit: 25 });
const okSig = sigs.find((s) => !s.err)?.signature ?? null;

/** Random 64-byte signature that was never sent — only for previewing the "waiting" state. */
function fakeSig(): string {
  const A = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let n = BigInt(`0x${randomBytes(64).toString("hex")}`);
  let out = "";
  while (n > 0n) {
    out = A[Number(n % 58n)] + out;
    n /= 58n;
  }
  return out;
}

await db.delete(intents).where(like(intents.idemKey, "dev-seed-%"));
const now = Date.now();
const states = [
  { name: "pending", status: "pending", expiresAt: now + 10 * 60_000, txSig: null },
  { name: "waiting", status: "approved", expiresAt: now + 10 * 60_000, txSig: fakeSig() },
  { name: "done", status: okSig ? "approved" : "filled", expiresAt: now + 10 * 60_000, txSig: okSig },
  { name: "failed", status: "failed", expiresAt: now - 60_000, txSig: null },
  { name: "expired", status: "pending", expiresAt: now - 60_000, txSig: null },
  { name: "cancelled", status: "cancelled", expiresAt: now - 60_000, txSig: null },
] as const;

for (const s of states) {
  const id = randomUUID();
  await db.insert(intents).values({
    id,
    userId: ADULT,
    kind: "prediction_buy",
    network: "devnet",
    params,
    quote,
    minOutput,
    reference: Keypair.generate().publicKey.toBase58(),
    idemKey: `dev-seed-${s.name}-${id}`,
    status: s.status,
    txSig: s.txSig,
    expiresAt: new Date(s.expiresAt),
  });
  console.log(`${s.name.padEnd(9)} ${WEB}/approve/${id}`);
}
console.log(`quote: $5 → ${(Number(q.output) / 1e6).toFixed(4)} YES (simulated), pool ${(view.yesPrice * 100).toFixed(1)}%`);
await client.end();
