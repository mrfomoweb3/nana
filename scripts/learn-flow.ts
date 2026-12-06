/**
 * The PRD judge path, end to end on devnet (PRD §3), against a running server with NANA_DEV_AUTH=true:
 *   a SOL hourly-style market closing in ~12 min → nana_start → list_markets → explain_market → quote_bet →
 *   create_trade_link → /t/:id re-quote → confirm (once; a second confirm is refused) → get_positions →
 *   [--settle] wait for the close, settle from Pyth, "did I win?" shows the result with proof.
 * Spends ~0.03 devnet SOL (one market). Run: npx tsx --env-file=apps/server/.env scripts/learn-flow.ts [--settle] [baseUrl]
 */
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

const { buildDeps } = await import("../apps/server/src/deps.js");
const { createHourlyMarkets } = await import("../apps/server/src/jobs/hourly.js");
const { settleDue } = await import("../apps/server/src/jobs/settle.js");

const settle = process.argv.includes("--settle");
const base = process.argv.slice(2).find((x) => x.startsWith("http")) ?? "http://localhost:8787";
const USER = "11111111-1111-4111-8111-111111111111";
let failures = 0;
const check = (cond: boolean, msg: string) => {
  console.log(`${cond ? "✓" : "✗"} ${msg}`);
  if (!cond) failures++;
};
const text = (r: { content?: unknown }) => ((r.content as { type: string; text?: string }[] | undefined) ?? []).map((x) => x.text ?? "").join("\n");
const post = async (path: string, body?: unknown) => {
  const r = await fetch(`${base}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) });
  return { status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, unknown> };
};

const d = buildDeps();
// 12 minutes: trading is open for 7 (it stops 5 min before close); the program needs at least 5.
const closesAt = new Date(Math.ceil((Date.now() + 12 * 60_000) / 60_000) * 60_000);
const [mk] = await createHourlyMarkets(d, "devnet", { assets: ["SOL"], closesAt, seedUsdc: 200 });
console.log("market:", mk?.id, mk?.status);
check(mk?.status === "created" || mk?.status === "exists", "market opened on devnet");
const marketId = mk!.id;

const c = new Client({ name: "nana-learn-flow", version: "1.0.0" });
await c.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { Authorization: `Bearer dev:${USER}` } } }));
const call = async (name: string, args: Record<string, unknown> = {}) => {
  const r = await c.callTool({ name, arguments: args });
  console.log(`\n── ${name}\n${text(r)}`);
  return r;
};

const names = (await c.listTools()).tools.map((t) => t.name);
for (const t of ["explain_market", "quote_bet", "create_trade_link", "get_positions", "claim_winnings", "get_learn_money"]) check(names.includes(t), `tool listed: ${t}`);

check(!(await call("nana_start")).isError, "nana_start");
const list = await call("list_markets", { asset: "SOL" });
check(text(list).includes(marketId), "list_markets shows the new SOL market");
const ex = await call("explain_market", { market_id: marketId });
check(!ex.isError && text(ex).includes("now on Pyth") && text(ex).includes("Not financial advice"), "explain_market: Pyth price, plain read, not-advice line");
const q = await call("quote_bet", { market_id: marketId, side: "yes", amount: 5 });
check(!q.isError && /you lose 5 demo dollars/.test(text(q)), "quote_bet: payout and loss");
const link = await call("create_trade_link", { market_id: marketId, side: "yes", amount: 5 });
const url = /https?:\/\/\S+\/t\/([0-9a-f-]{36})/.exec(text(link));
check(!link.isError && Boolean(url), "create_trade_link returns a /t/:id link");
const id = url![1]!;

const page = await fetch(`${base}/api/intents/${id}`).then((r) => r.json() as Promise<{ state: string; network: string }>);
check(page.state === "pending" && page.network === "devnet", "page loads the stored bet (pending, devnet)");
const rq = await post(`/api/t/${id}/quote`);
check(rq.status === 200 && Array.isArray(rq.body.rows), "page re-quotes on load");
const conf = await post(`/api/t/${id}/confirm`, { seenShares: rq.body.sharesOut });
console.log("confirm:", conf.status, conf.body);
check(conf.status === 200 && conf.body.ok === true, "confirm places the bet from the practice wallet");
const again = await post(`/api/t/${id}/confirm`, { seenShares: rq.body.sharesOut });
check(again.status === 409 && again.body.code === "INTENT_USED", "a second confirm is refused (one link = one bet)");
const after = await fetch(`${base}/api/intents/${id}`).then((r) => r.json() as Promise<{ state: string; explorerUrl: string | null }>);
check(after.state === "done" && Boolean(after.explorerUrl), "page shows done + Solscan link");

const pos = await call("get_positions");
check(text(pos).includes("YES on"), "get_positions shows the open bet");

if (settle) {
  const wait = closesAt.getTime() + 62_000 - Date.now();
  console.log(`\nwaiting ${Math.round(wait / 1000)} s for close + 60 s…`);
  await new Promise((r) => setTimeout(r, wait));
  let res = await settleDue(d, "devnet");
  for (let i = 0; i < 6 && res.some((x) => x.id === marketId && x.status === "waiting"); i++) {
    await new Promise((r) => setTimeout(r, 20_000));
    res = await settleDue(d, "devnet");
  }
  const mine = res.find((x) => x.id === marketId);
  console.log("settle:", mine);
  check(mine?.status === "resolved" || mine?.status === "synced", "market settled from Pyth");
  const won = await call("get_positions");
  check(/Won ✓|Lost ✗/.test(text(won)) && text(won).includes("Pyth said"), "did I win? → result with Pyth proof");
}

await c.close();
console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
process.exit(failures ? 1 : 0);
