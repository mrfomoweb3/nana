/**
 * The in-chat bet card, end to end on devnet, against a running server with NANA_DEV_AUTH=true:
 * the card resource is served, create_trade_link links to it, trade_link_* are app-only, another person can't
 * use someone else's bet, the card re-quotes and confirms once, and a second confirm is refused.
 * Spends ~0.03 devnet SOL (one market). Run: npx tsx --env-file=apps/server/.env scripts/card-flow.ts [baseUrl]
 */
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

const { buildDeps } = await import("../apps/server/src/deps.js");
const { createHourlyMarkets } = await import("../apps/server/src/jobs/hourly.js");

const base = process.argv.slice(2).find((x) => x.startsWith("http")) ?? "http://localhost:8787";
const ALICE = "22222222-2222-4222-8222-222222222222";
const MALLORY = "33333333-3333-4333-8333-333333333333";
let failures = 0;
const check = (cond: boolean, msg: string) => {
  console.log(`${cond ? "✓" : "✗"} ${msg}`);
  if (!cond) failures++;
};
const text = (r: { content?: unknown }) => ((r.content as { type: string; text?: string }[] | undefined) ?? []).map((x) => x.text ?? "").join("\n");
const sc = (r: { structuredContent?: unknown }) => (r.structuredContent ?? {}) as Record<string, unknown>;

async function client(user: string) {
  const c = new Client({ name: "nana-card-flow", version: "1.0.0" });
  await c.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { Authorization: `Bearer dev:${user}` } } }));
  return c;
}

const d = buildDeps();
const closesAt = new Date(Math.ceil((Date.now() + 12 * 60_000) / 60_000) * 60_000);
const [mk] = await createHourlyMarkets(d, "devnet", { assets: ["SOL"], closesAt, seedUsdc: 200 });
check(mk?.status === "created" || mk?.status === "exists", `market opened: ${mk?.id}`);
const marketId = mk!.id;

const alice = await client(ALICE);
const mallory = await client(MALLORY);

const tools = (await alice.listTools()).tools;
const meta = (n: string) => (tools.find((t) => t.name === n)?._meta ?? {}) as { ui?: { resourceUri?: string; visibility?: string[] } };
check(meta("create_trade_link").ui?.resourceUri === "ui://nana/quote-card.html", "create_trade_link shows the bet card");
check(JSON.stringify(meta("trade_link_quote").ui?.visibility) === '["app"]', "trade_link_quote is app-only");
check(JSON.stringify(meta("trade_link_confirm").ui?.visibility) === '["app"]', "trade_link_confirm is app-only");

const res = await alice.readResource({ uri: "ui://nana/quote-card.html" });
const html = (res.contents[0] as { text?: string; mimeType?: string } | undefined) ?? {};
check(Boolean(html.text?.includes('id="root"')) && html.mimeType === "text/html;profile=mcp-app", "card HTML is served as an MCP App");

await alice.callTool({ name: "nana_start", arguments: {} });
const link = await alice.callTool({ name: "create_trade_link", arguments: { market_id: marketId, side: "yes", amount: 5 } });
const l = sc(link).link as { intentId: string } | undefined;
check(!link.isError && Boolean(l?.intentId) && Array.isArray(sc(link).rows), "create_trade_link returns the card data (intent, rows)");
const id = l!.intentId;

const steal = await mallory.callTool({ name: "trade_link_confirm", arguments: { intent_id: id } });
check(Boolean(steal.isError) && sc(steal).errorCode === "NOT_FOUND", "someone else can't confirm this bet");

const q = await alice.callTool({ name: "trade_link_quote", arguments: { intent_id: id } });
const quote = sc(q).quote as { sharesOut: string; rows: unknown[] } | undefined;
check(!q.isError && Boolean(quote?.sharesOut) && (quote?.rows.length ?? 0) >= 4, `card re-quote: ${text(q).split("\n").pop()}`);

const c1 = await alice.callTool({ name: "trade_link_confirm", arguments: { intent_id: id, seen_shares: quote!.sharesOut } });
check(!c1.isError && sc(c1).done === true, `confirm from the card: ${text(c1).split("\n").pop()}`);
const c2 = await alice.callTool({ name: "trade_link_confirm", arguments: { intent_id: id, seen_shares: quote!.sharesOut } });
check(Boolean(c2.isError) && sc(c2).errorCode === "INTENT_USED", "second confirm is refused (one link, one bet)");

const pos = await alice.callTool({ name: "get_positions", arguments: {} });
check(text(pos).includes("YES"), "get_positions shows the bet");

await alice.close();
await mallory.close();
console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
process.exit(failures ? 1 : 0);
