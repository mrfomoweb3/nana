/**
 * Profile sync, end to end against a running server with NANA_DEV_AUTH=true (no SOL spent):
 * my_profile shows the profile card (wallet made if missing), set_nickname changes it, get_sync_code gives a
 * one-time code, the code signs a browser in as the SAME person (/api/me agrees), and it can't be used twice.
 * Run: npx tsx --env-file=apps/server/.env scripts/profile-flow.ts [baseUrl]
 */
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

const base = process.argv.slice(2).find((x) => x.startsWith("http")) ?? "http://localhost:8787";
let failures = 0;
const check = (cond: boolean, msg: string) => {
  console.log(`${cond ? "✓" : "✗"} ${msg}`);
  if (!cond) failures++;
};
const sc = (r: { structuredContent?: unknown }) => (r.structuredContent ?? {}) as Record<string, unknown>;
const text = (r: { content?: unknown }) => ((r.content as { text?: string }[] | undefined) ?? []).map((x) => x.text ?? "").join("\n");

// Start like a real person: a guest sign-in on the web makes the account (Better Auth user + Nana users row).
const anon = await fetch(`${base}/api/auth/sign-in/anonymous`, { method: "POST", headers: { "content-type": "application/json", origin: process.env.WEB_URL ?? base }, body: "{}" });
const USER = ((await anon.json()) as { user?: { id?: string } }).user?.id ?? "";
check(anon.ok && Boolean(USER), "a new guest account");

const c = new Client({ name: "nana-profile-flow", version: "1.0.0" });
await c.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { Authorization: `Bearer dev:${USER}` } } }));

const tools = (await c.listTools()).tools;
const ui = (n: string) => (tools.find((t) => t.name === n)?._meta as { ui?: { resourceUri?: string } } | undefined)?.ui?.resourceUri;
check(ui("my_profile") === "ui://nana/profile-card.html", "my_profile shows the profile card");
check(tools.some((t) => t.name === "get_sync_code") && tools.some((t) => t.name === "set_nickname"), "set_nickname and get_sync_code are listed");

const nick = `Tester ${Math.floor(Math.random() * 900 + 100)}`;
const set = await c.callTool({ name: "set_nickname", arguments: { nickname: nick } });
check(!set.isError && (sc(set).profile as { nickname?: string })?.nickname === nick, `set_nickname → ${nick}`);
const bad = await c.callTool({ name: "set_nickname", arguments: { nickname: "!!!" } });
check(Boolean(bad.isError) && sc(bad).errorCode === "BAD_NICKNAME", "a bad nickname is refused in plain words");

const prof = await c.callTool({ name: "my_profile", arguments: {} });
const p = sc(prof).profile as { wallet?: { address?: string }; stats?: unknown } | undefined;
const dash = (sc(prof).dashboard as { url?: string } | undefined)?.url ?? "";
check(!prof.isError && Boolean(p?.wallet?.address) && Boolean(p?.stats) && /\/link\?code=[A-Z0-9]{6}$/.test(dash), "my_profile: wallet, stats and a dashboard link");
console.log(text(prof).split("\n").slice(1, 5).join("\n"));

const code = await c.callTool({ name: "get_sync_code", arguments: {} });
const raw = String(sc(code).code ?? "");
check(/^[A-Z0-9]{3}-[A-Z0-9]{3}$/.test(raw), `get_sync_code → ${raw}`);

const signIn = (cd: string) => fetch(`${base}/api/auth/sign-in/sync-code`, { method: "POST", headers: { "content-type": "application/json", origin: process.env.WEB_URL ?? base }, body: JSON.stringify({ code: cd }) });
const r1 = await signIn(raw.toLowerCase());
const cookie = (r1.headers.getSetCookie?.() ?? []).map((x) => x.split(";")[0]).join("; ");
check(r1.ok && cookie.includes("session_token"), "the code signs a browser in (any case, with or without the dash)");
const me = (await fetch(`${base}/api/me`, { headers: { cookie } }).then((r) => r.json())) as { nickname?: string; demo?: { wallet?: string } };
check(me.nickname === nick && me.demo?.wallet === p?.wallet?.address, "web /api/me is the same profile: same nickname and wallet");
const r2 = await signIn(raw);
check(r2.status === 400, "the same code can't be used twice");

const link = new URL(dash).searchParams.get("code")!;
const r3 = await signIn(link);
check(r3.ok, "the dashboard link from chat signs in once");
const r4 = await signIn("ZZZ-ZZZ");
check(r4.status === 400, "a wrong code is refused");

await c.close();
console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
process.exit(failures ? 1 : 0);
