/** Local dev only: insert one market row that points at a live devnet pm-AMM market (not a Nana market). */
import { Connection } from "@solana/web3.js";
import { PMAMM_PROGRAM_ID, USDC_DEVNET_MINT } from "@nana/config";
import { MARKET_ACCOUNT_SIZE, makeClient, viewMarket } from "@nana/chain";
import { createDb, markets } from "@nana/db";
const conn = new Connection("https://api.devnet.solana.com", "confirmed");
const all = await makeClient(conn, PMAMM_PROGRAM_ID, USDC_DEVNET_MINT).fetchAllMarkets(MARKET_ACCOUNT_SIZE);
const now = Date.now() / 1000;
const m = all.map((x) => viewMarket(x.publicKey, x.account)).find((v) => v.collateralMint === USDC_DEVNET_MINT && !v.resolved && v.endTs > now + 3600 && v.reserveYes > 0);
if (!m) throw new Error("no live market");
const { db, client } = createDb(process.env.DATABASE_URL ?? "postgres://localhost:5432/nana_dev");
await db.insert(markets).values({
  id: "dev-live-1", network: "devnet", kind: "event", category: "news", question: m.name, onchainName: m.name.slice(0, 60),
  yesMeans: "the event happens", noMeans: "it does not", closesAt: new Date(m.endTs * 1000), resolveAfter: new Date(m.endTs * 1000),
  sources: [{ name: "Dev test source", url: "https://example.com" }], marketPda: m.pda, marketId: BigInt(m.marketId), createSig: "dev", seedUsdc: 0n,
}).onConflictDoNothing();
console.log("seeded dev-live-1 →", m.name, m.pda, `yes=${(m.yesPrice * 100).toFixed(1)}%`);
await client.end();
