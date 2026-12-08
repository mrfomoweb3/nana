/**
 * Chart card, end to end against a running server with NANA_DEV_AUTH=true:
 * analyze_chart opens the interactive chart card, chart_view is app-only (hidden from the model), the card's HTML
 * is served as an MCP App, and (if the server can reach Coinbase) both tools return a drawable chart.
 * Run: npx tsx scripts/chart-flow.ts [baseUrl]
 */
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

const base = process.argv.slice(2).find((x) => x.startsWith("http")) ?? "http://localhost:8787";
let failures = 0;
const check = (cond: boolean, msg: string) => {
  console.log(`${cond ? "✓" : "✗"} ${msg}`);
  if (!cond) failures++;
};
type Meta = { ui?: { resourceUri?: string; visibility?: string[] } };

const anon = await fetch(`${base}/api/auth/sign-in/anonymous`, { method: "POST", headers: { "content-type": "application/json", origin: process.env.WEB_URL ?? base }, body: "{}" });
const USER = ((await anon.json()) as { user?: { id?: string } }).user?.id ?? "";
check(anon.ok && Boolean(USER), "a new guest account");

const c = new Client({ name: "nana-chart-flow", version: "1.0.0" });
await c.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { Authorization: `Bearer dev:${USER}` } } }));
const tools = (await c.listTools()).tools;
const meta = (n: string) => tools.find((t) => t.name === n)?._meta as Meta | undefined;
check(meta("analyze_chart")?.ui?.resourceUri === "ui://nana/chart-card.html", "analyze_chart opens the chart card");
check(JSON.stringify(meta("chart_view")?.ui?.visibility) === '["app"]', "chart_view is app-only");

const res = await c.readResource({ uri: "ui://nana/chart-card.html" });
const html = (res.contents[0] as { text?: string; mimeType?: string } | undefined) ?? {};
check(html.mimeType === "text/html;profile=mcp-app" && (html.text ?? "").includes("nana-chart-card"), "chart card HTML is served as an MCP App");

const a = await c.callTool({ name: "analyze_chart", arguments: { asset: "SOL", timeframe: "1h" } });
const sc = (a.structuredContent ?? {}) as { chart?: { candles?: unknown[] }; errorCode?: string };
if (a.isError && sc.errorCode === "CHART_LATE") console.log("• prices unreachable from here (CHART_LATE): data checks skipped");
else {
  check((sc.chart?.candles?.length ?? 0) >= 60, "analyze_chart returns a drawable chart");
  const v = await c.callTool({ name: "chart_view", arguments: { asset: "SOL", timeframe: "4h" } });
  const vc = (v.structuredContent ?? {}) as { chart?: { timeframe?: string; candles?: unknown[] } };
  check(vc.chart?.timeframe === "4h" && (vc.chart.candles?.length ?? 0) >= 60, "chart_view switches to 4H");
}
await c.close();
console.log(failures ? `${failures} FAILED` : "ALL PASSED");
process.exit(failures ? 1 : 0);
