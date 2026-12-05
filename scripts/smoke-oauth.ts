/**
 * End-to-end OAuth test, acting like Claude/ChatGPT adding Nana as a connector:
 * discovery → dynamic client registration → authorize (PKCE) → /login (guest) → /consent → token → MCP call.
 * Run against a running web (proxy) + server: BASE=http://localhost:3000 npx tsx scripts/smoke-oauth.ts
 */
import { createHash, randomBytes } from "node:crypto";

const BASE = (process.env.BASE ?? "http://localhost:3000").replace(/\/$/, "");
const REDIRECT = "https://smoke.nana.invalid/callback"; // https like Claude/ChatGPT; never fetched
let failed = 0;
const check = (ok: boolean, msg: string) => {
  console.log(ok ? "✓" : "✗", msg);
  if (!ok) failed++;
};

// Minimal cookie jar for the browser part of the flow.
const jar = new Map<string, string>();
const cookieHeader = () => [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
function keepCookies(r: Response) {
  for (const c of r.headers.getSetCookie()) {
    const [pair] = c.split(";");
    const i = pair!.indexOf("=");
    jar.set(pair!.slice(0, i).trim(), pair!.slice(i + 1));
  }
}
async function browser(url: string, init: RequestInit = {}) {
  const r = await fetch(url, { ...init, redirect: "manual", headers: { ...(init.headers as Record<string, string>), cookie: cookieHeader(), origin: BASE } });
  keepCookies(r);
  return r;
}

// 1. Discovery, as an MCP client does it.
const challenge = await fetch(`${BASE}/mcp`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: "{}" });
const wa = challenge.headers.get("www-authenticate") ?? "";
check(challenge.status === 401 && wa.includes("resource_metadata"), `unauthenticated /mcp → 401 with resource_metadata (${challenge.status})`);
const prmUrl = /resource_metadata="([^"]+)"/.exec(wa)?.[1] ?? `${BASE}/.well-known/oauth-protected-resource/mcp`;
const prm = (await (await fetch(prmUrl)).json()) as { resource: string; authorization_servers: string[] };
check(prm.resource === `${BASE}/mcp`, `protected resource = ${prm.resource}`);
const issuer = prm.authorization_servers[0]!;
const asPath = new URL(issuer).pathname.replace(/\/$/, "");
const as = (await (await fetch(`${new URL(issuer).origin}/.well-known/oauth-authorization-server${asPath}`)).json()) as Record<string, string>;
check(Boolean(as.authorization_endpoint && as.token_endpoint && as.registration_endpoint), "authorization server metadata has authorize, token and register endpoints");

// 2. Dynamic client registration (public client, PKCE).
const reg = await fetch(as.registration_endpoint!, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ client_name: "Nana smoke test", redirect_uris: [REDIRECT], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] }),
});
const client = (await reg.json()) as { client_id?: string };
check(reg.ok && Boolean(client.client_id), `client registered (${reg.status})`);

// 3. Authorize with PKCE → should land on /login.
const verifier = randomBytes(32).toString("base64url");
const codeChallenge = createHash("sha256").update(verifier).digest("base64url");
const state = randomBytes(8).toString("hex");
const authUrl = new URL(as.authorization_endpoint!);
for (const [k, v] of Object.entries({ response_type: "code", client_id: client.client_id!, redirect_uri: REDIRECT, code_challenge: codeChallenge, code_challenge_method: "S256", state, resource: prm.resource, scope: "openid profile offline_access" }))
  authUrl.searchParams.set(k, v);
// A browser navigation (Accept: text/html) gets a 302; other clients get { redirect, url } JSON.
const a1 = await browser(authUrl.toString(), { headers: { accept: "text/html" } });
const loginUrl = a1.headers.get("location") ?? ((await a1.json().catch(() => ({}))) as { url?: string }).url ?? "";
check(loginUrl.includes("/login"), `authorize → login page (${a1.status})`);
const loginQuery = new URL(loginUrl, BASE).search.slice(1);
const pageOk = (await browser(new URL(loginUrl, BASE).toString())).ok;
check(pageOk, "login page renders");

// 4. "Continue as a guest" — what the login page's button sends (oauth_query attached by the client plugin).
const signIn = await browser(`${BASE}/api/auth/sign-in/anonymous`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify({ oauth_query: loginQuery }) });
let next = ((await signIn.json().catch(() => ({}))) as { url?: string }).url ?? "";
check(signIn.ok && Boolean(next), `guest sign-in continues the flow (${signIn.status})`);

// 5. Consent page, if asked.
if (next.includes("/consent")) {
  const consentQuery = new URL(next, BASE).search.slice(1);
  check((await browser(new URL(next, BASE).toString())).ok, "consent page renders");
  const c = await browser(`${BASE}/api/auth/oauth2/consent`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify({ accept: true, oauth_query: consentQuery }) });
  next = ((await c.json().catch(() => ({}))) as { url?: string }).url ?? "";
  check(c.ok && next.startsWith(REDIRECT), `consent → back to the client (${c.status})`);
}
const back = new URL(next);
check(back.searchParams.get("state") === state && Boolean(back.searchParams.get("code")), "redirect carries the code and the same state");

// 6. Token exchange.
const tok = await fetch(as.token_endpoint!, {
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({ grant_type: "authorization_code", code: back.searchParams.get("code")!, redirect_uri: REDIRECT, client_id: client.client_id!, code_verifier: verifier, resource: prm.resource }),
});
const t = (await tok.json()) as { access_token?: string; refresh_token?: string };
check(tok.ok && Boolean(t.access_token), `token issued (${tok.status}); refresh token: ${Boolean(t.refresh_token)}`);

// 7. Use it: MCP tools/list and nana_start.
const call = async (method: string, params: unknown) => {
  const r = await fetch(`${BASE}/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${t.access_token}`, "mcp-protocol-version": "2025-06-18" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const text = await r.text();
  const json = text.startsWith("{") ? text : (/^data: (.*)$/m.exec(text)?.[1] ?? "{}");
  return { status: r.status, body: JSON.parse(json) as { result?: { tools?: { name: string }[]; content?: { text?: string }[] } } };
};
await call("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "smoke", version: "1" } });
const tools = await call("tools/list", {});
const names = tools.body.result?.tools?.map((x) => x.name) ?? [];
check(tools.status === 200 && names.includes("nana_start"), `MCP with OAuth token lists tools: ${names.join(", ")}`);
const start = await call("tools/call", { name: "nana_start", arguments: {} });
const said = start.body.result?.content?.[0]?.text ?? "";
check(said.includes("Learn mode"), `nana_start answers a new guest: "${said.split("\n")[0]}"`);

console.log(failed ? `\n${failed} FAILED` : "\nALL PASSED");
process.exit(failed ? 1 : 0);
