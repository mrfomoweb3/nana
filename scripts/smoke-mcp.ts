/**
 * MCP smoke test (§18.3): tool lists per account type + calls. Needs the server running with NANA_DEV_AUTH=true.
 * Run: pnpm tsx scripts/smoke-mcp.ts [baseUrl]
 */
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

const base = process.argv[2] ?? "http://localhost:8787";
const ADULT = "11111111-1111-4111-8111-111111111111";
const CHILD = "22222222-2222-4222-8222-222222222222";
let failures = 0;
const check = (cond: boolean, msg: string) => { console.log(`${cond ? "✓" : "✗"} ${msg}`); if (!cond) failures++; };

async function connect(userId: string) {
  const c = new Client({ name: "nana-smoke", version: "1.0.0" });
  await c.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { Authorization: `Bearer dev:${userId}` } } }));
  return c;
}
const text = (r: { content?: unknown }) => ((r.content as { type: string; text?: string }[] | undefined) ?? []).map((x) => x.text ?? "").join("\n");

const adult = await connect(ADULT);
const at = (await adult.listTools()).tools.map((t) => t.name);
console.log("adult tools:", at.join(", "));
check(at.includes("nana_start") && at.includes("list_markets"), "adult sees core tools");
for (const t of (await adult.listTools()).tools) check(Boolean(t.annotations) && t.inputSchema.additionalProperties === false, `${t.name}: annotations + strict schema`);

const start = await adult.callTool({ name: "nana_start", arguments: {} });
console.log(text(start)); check(!start.isError && text(start).startsWith("🧪"), "nana_start returns banner + text");

const list = await adult.callTool({ name: "list_markets", arguments: { mode: "learn" } });
console.log(text(list));
// Any of Nana's own Learn markets (made by the ladder job / keeper), e.g. "sol-above-72-20261203-learn".
const firstId = /([a-z]+-(?:above-[\d.]+|1h)-\d{8}(?:-\d{4})?-learn)/.exec(text(list))?.[1];
check(!list.isError && Boolean(firstId), `list_markets shows Nana's own markets (${firstId ?? "none"})`);
check(/YES \d/.test(text(list)), "list_markets has live odds from chain");

const gm = await adult.callTool({ name: "get_market", arguments: { market_id: firstId ?? "missing" } });
console.log(text(gm)); check(!gm.isError && text(gm).includes("If it is still unclear 72 hours later, NO wins."), "get_market shows rules text");

const bad = await adult.callTool({ name: "list_markets", arguments: { mode: "learn", sneaky: 1 } }).catch((e: Error) => ({ isError: true, content: [{ type: "text", text: e.message }] }));
check(Boolean(bad.isError), "unknown keys rejected (strict schema)");

const chart = await adult.callTool({ name: "analyze_chart", arguments: { asset: "SOL" } });
console.log(text(chart)); check(!chart.isError && text(chart).includes("not a promise"), "analyze_chart answers plainly with live candles");

const child = await connect(CHILD);
const ct = (await child.listTools()).tools.map((t) => t.name);
console.log("child tools:", ct.join(", "));
for (const t of ["claim_winnings", "set_limits", "real_mode_setup", "cancel_intent", "private_send", "private_balance"]) check(!ct.includes(t), `child cannot see ${t}`);
const cl = await child.callTool({ name: "list_markets", arguments: { mode: "real" } });
check(text(cl).startsWith("🧪"), "child asking for real still gets Learn");

await adult.close(); await child.close();
console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
process.exit(failures ? 1 : 0);
