/**
 * Devnet settlement test: one SOL market closing in ~7 min (program minimum 5 min), a YES buyer and a NO buyer (local test users),
 * then settlement from Pyth at the exact close, on-chain resolve, LP residuals, and auto-claim for the winner.
 * Run: npx tsx --env-file=apps/server/.env scripts/settle-test.ts
 */
const { buildDeps } = await import("../apps/server/src/deps.js");
const { createDailyLadders } = await import("../apps/server/src/jobs/ladders.js");
const { settleDue } = await import("../apps/server/src/jobs/settle.js");
const { placeLearnBuy, demoWallet, demoBalance } = await import("../apps/server/src/services/learn.js");
const { eq, markets, trades } = await import("@nana/db");

const d = buildDeps();
const A = "11111111-1111-4111-8111-111111111111"; // buys YES
const B = "22222222-2222-4222-8222-222222222222"; // buys NO
const closesAt = new Date(Math.ceil((Date.now() + 420_000) / 1000) * 1000); // program minimum is 300 s
const [mk] = await createDailyLadders(d, "devnet", { assets: ["SOL"], multipliers: [1], closesAt, seedUsdc: 100 });
console.log("market:", mk);
if (!mk || mk.status !== "created") process.exit(1);

for (const [u, side] of [[A, "yes"], [B, "no"]] as const) {
  const w = await demoWallet(d, u);
  const r = await placeLearnBuy(d, u, mk.id, side, 5_000_000n);
  console.log(`${side.toUpperCase()} buyer bought ${Number(r.sharesOut) / 1e6} shares; balance ${Number(await demoBalance(d, w.keypair.publicKey)) / 1e6}`);
}

const wait = closesAt.getTime() + 62_000 - Date.now();
console.log(`waiting ${Math.round(wait / 1000)} s for close + 60 s…`);
await new Promise((r) => setTimeout(r, wait));
let res = await settleDue(d, "devnet");
for (let i = 0; i < 6 && res.some((x) => x.status === "waiting"); i++) {
  console.log("Pyth not ready yet:", res.map((x) => x.note).join("; "));
  await new Promise((r) => setTimeout(r, 15_000));
  res = await settleDue(d, "devnet");
}
console.log("settle:", res);
const [row] = await d.db.select().from(markets).where(eq(markets.id, mk.id));
console.log("db:", row?.status, row?.outcome, JSON.stringify(row?.evidence).slice(0, 220));
const rows = await d.db.select().from(trades).where(eq(trades.marketId, mk.id));
for (const t of rows) console.log(" trade", t.userId.slice(0, 4), t.kind, t.side, Number(t.usdcIn) / 1e6, Number(t.sharesOut) / 1e6, t.txSig.slice(0, 12));
for (const u of [A, B]) console.log(" balance", u.slice(0, 4), Number(await demoBalance(d, (await demoWallet(d, u)).keypair.publicKey)) / 1e6);
process.exit(0);
