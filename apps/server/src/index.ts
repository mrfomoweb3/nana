/** HTTP entry: /healthz, /mcp (Streamable HTTP, both protocol eras), Better Auth sign-in, approval APIs. */
import express, { type Request as ExpressReq, type Response as ExpressRes } from "express";
import helmet from "helmet";
import { createMcpHandler, type AuthInfo } from "@modelcontextprotocol/server";
import { toNodeHandler } from "@modelcontextprotocol/node";
import { toNodeHandler as authNode } from "better-auth/node";
import { requireMcpAuth } from "@better-auth/mcp";
import { oauthProviderAuthServerMetadata } from "@better-auth/oauth-provider";
import { emailSignInEnabled, makeAuth } from "./auth.js";
import { meRouter } from "./api/me.js";
import { marketsRouter } from "./api/markets.js";
import { leaderboardRouter } from "./api/leaderboard.js";
import { startKeeper } from "./jobs/keeper.js";
import { sql } from "@nana/db";
import { buildDeps } from "./deps.js";
import { buildServer } from "./mcp/server.js";
import { loadSession } from "./session.js";
import { buildLearnWalletTx, buildPayTx, intentSummary, reportSubmitted, UUID_V4 } from "./services/intents.js";
import { confirmLearnIntent, requoteIntent } from "./services/trade-links.js";
import { LearnError } from "./services/learn.js";
import { errorText } from "@nana/copy";

const d = buildDeps();
const auth = makeAuth(d.env, d.db, d.log);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const mcp = createMcpHandler(
  async ({ authInfo }) => {
    const userId = authInfo?.extra?.userId;
    if (typeof userId !== "string") throw new Error("unauthenticated");
    const s = await loadSession(d.db, userId);
    if (!s) throw new Error("unknown user");
    return buildServer(d, s);
  },
  { legacy: "stateless", onerror: (err) => d.log.error({ err: err.message }, "mcp") },
);

const unauthorized = () =>
  new Response(JSON.stringify({ jsonrpc: "2.0", error: { code: -32001, message: "Unauthorized" }, id: null }), {
    status: 401,
    headers: { "content-type": "application/json" },
  });

/** Production path: OAuth access token (JWT) from Better Auth, audience-bound to APP_URL/mcp. */
const mcpWithOAuth = requireMcpAuth(auth, (request, claims) => {
  if (typeof claims.sub !== "string") return unauthorized();
  const scopes = typeof claims.scope === "string" ? claims.scope.split(" ") : [];
  const clientId = typeof claims.azp === "string" ? claims.azp : typeof claims.client_id === "string" ? claims.client_id : "oauth";
  const info: AuthInfo = { token: "oauth", clientId, scopes, extra: { userId: claims.sub } };
  return mcp.fetch(request, { authInfo: info });
}, { resource: `${d.env.APP_URL.replace(/\/$/, "")}/mcp` });

/** Local testing only: "Bearer dev:<uuid>" when NANA_DEV_AUTH=true (refused in production by config). */
function devAuth(header: string | null): AuthInfo | null {
  if (!d.env.NANA_DEV_AUTH || !header?.startsWith("Bearer dev:")) return null;
  const userId = header.slice("Bearer dev:".length);
  return UUID.test(userId) ? { token: "dev", clientId: "dev", scopes: [], extra: { userId } } : null;
}

const mcpNode = toNodeHandler({
  fetch: (request: Request) => {
    const dev = devAuth(request.headers.get("authorization"));
    return dev ? mcp.fetch(request, { authInfo: dev }) : mcpWithOAuth(request);
  },
});

const app = express();
app.disable("x-powered-by");
app.use(helmet());

// Better Auth reads the raw body itself, so it is mounted before express.json (its docs).
const authHandler = authNode(auth);
app.all("/api/auth/{*rest}", (req: ExpressReq, res: ExpressRes) => void authHandler(req, res));
// RFC 9728 protected-resource metadata (served by the mcp plugin's onRequest).
app.get(["/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/{*rest}"], (req: ExpressReq, res: ExpressRes) => void authHandler(req, res));
// RFC 8414 authorization-server metadata, at the root and path-inserted for the /api/auth issuer.
const asMetadata = authNode(oauthProviderAuthServerMetadata(auth));
app.get(["/.well-known/oauth-authorization-server", "/.well-known/oauth-authorization-server/{*rest}", "/.well-known/openid-configuration", "/api/auth/.well-known/openid-configuration"], (req: ExpressReq, res: ExpressRes) => void asMetadata(req, res));

app.use(express.json({ limit: "64kb" }));

// The signed-in person's dashboard (session cookie).
app.use("/api", meRouter(d, auth));
app.use("/api", marketsRouter(d));
app.use("/api", leaderboardRouter(d));

/** What the login page can offer. */
app.get("/api/login-options", (_req: ExpressReq, res: ExpressRes) => {
  res.set("Cache-Control", "no-store").json({ guest: true, email: emailSignInEnabled(d.env) });
});

app.get("/healthz", async (_req: ExpressReq, res: ExpressRes) => {
  const checks: Record<string, boolean> = {};
  await Promise.all([
    d.db.execute(sql`select 1`).then(() => (checks.db = true), () => (checks.db = false)),
    d.conn.devnet.getSlot().then(() => (checks.rpcDevnet = true), () => (checks.rpcDevnet = false)),
    d.conn.mainnet.getSlot().then(() => (checks.rpcMainnet = true), () => (checks.rpcMainnet = false)),
  ]);
  const okAll = Object.values(checks).every(Boolean);
  res.status(okAll ? 200 : 503).json({ ok: okAll, checks, paused: d.env.TRADING_PAUSED });
});

// ---- Approval page + Solana Pay (§7.3, §11). Intent ids are unguessable v4 uuids with a 10-minute life.
const noStore = (res: ExpressRes) => res.set("Cache-Control", "no-store");
const badId = (req: ExpressReq, res: ExpressRes) => {
  if (UUID_V4.test(String(req.params.id))) return false;
  res.status(404).json({ code: "NOT_FOUND" });
  return true;
};

app.get("/api/intents/:id", async (req: ExpressReq, res: ExpressRes) => {
  noStore(res);
  if (badId(req, res)) return;
  try {
    const s = await intentSummary(d, String(req.params.id));
    if (!s) return void res.status(404).json({ code: "NOT_FOUND" });
    res.json(s);
  } catch (err) {
    d.log.error({ err: String(err) }, "intent summary");
    res.status(500).json({ code: "INTERNAL" });
  }
});

app.post("/api/intents/:id/submitted", async (req: ExpressReq, res: ExpressRes) => {
  noStore(res);
  if (badId(req, res)) return;
  const body = (req.body ?? {}) as { signature?: unknown; account?: unknown };
  const r = await reportSubmitted(d, String(req.params.id), body.signature, body.account);
  res.status(r.http).json({ ok: r.http === 200, ...(r.code ? { code: r.code } : {}) });
});

// ---- Learn trade links (/t/:id, PRD M3): re-quote on load and before confirming; confirm places the one trade.
const learnFail = (res: ExpressRes, err: unknown) => {
  if (err instanceof LearnError) {
    const http = err.code === "NOT_FOUND" ? 404 : err.code === "INTENT_EXPIRED" ? 410 : err.code === "INTENT_USED" ? 409 : err.code === "INTERNAL" ? 500 : 422;
    const vars = Object.fromEntries(Object.entries(err.vars).map(([k, v]) => [k, String(v)]));
    return void res.status(http).json({ code: err.code, message: errorText(err.code, vars) });
  }
  d.log.error({ err: String(err).slice(0, 300) }, "trade link");
  res.status(500).json({ code: "INTERNAL", message: errorText("INTERNAL") });
};
app.post("/api/t/:id/quote", async (req: ExpressReq, res: ExpressRes) => {
  noStore(res);
  if (badId(req, res)) return;
  try {
    res.json(await requoteIntent(d, String(req.params.id)));
  } catch (err) {
    learnFail(res, err);
  }
});
app.post("/api/t/:id/confirm", async (req: ExpressReq, res: ExpressRes) => {
  noStore(res);
  if (badId(req, res)) return;
  if (d.env.TRADING_PAUSED) return void res.status(503).json({ code: "PAUSED", message: errorText("PAUSED") });
  const seen = (req.body as { seenShares?: unknown } | undefined)?.seenShares;
  if (seen !== undefined && (typeof seen !== "string" || !/^\d{1,20}$/.test(seen))) return void res.status(400).json({ code: "BAD_AMOUNT", message: errorText("BAD_AMOUNT") });
  try {
    const r = await confirmLearnIntent(d, String(req.params.id), typeof seen === "string" ? BigInt(seen) : null);
    res.status(r.ok ? 200 : 409).json(r.ok ? r : { ...r, message: errorText("PRICE_MOVED") });
  } catch (err) {
    learnFail(res, err);
  }
});
app.post("/api/t/:id/wallet-tx", async (req: ExpressReq, res: ExpressRes) => {
  noStore(res);
  if (!UUID_V4.test(String(req.params.id))) return void res.status(404).json({ code: "NOT_FOUND", message: errorText("NOT_FOUND") });
  try {
    const r = await buildLearnWalletTx(d, String(req.params.id), (req.body as { account?: unknown } | undefined)?.account);
    if (r.ok) return void res.json({ transaction: r.transaction, message: r.message });
    res.status(r.http).json({ code: r.code, message: r.message });
  } catch (err) {
    d.log.error({ err: String(err).slice(0, 300) }, "wallet-tx");
    res.status(500).json({ code: "INTERNAL", message: errorText("INTERNAL") });
  }
});

// Solana Pay transaction request: wallets call these from anywhere, so CORS is open (spec requirement).
const payCors = (res: ExpressRes) =>
  res.set({ "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" });
app.options("/api/pay/:id", (_req: ExpressReq, res: ExpressRes) => void payCors(res).status(204).end());
app.get("/api/pay/:id", (_req: ExpressReq, res: ExpressRes) => {
  payCors(res);
  res.json({ label: "Nana", icon: `${d.env.WEB_URL}/nana-icon.svg` });
});
app.post("/api/pay/:id", async (req: ExpressReq, res: ExpressRes) => {
  payCors(res);
  noStore(res);
  if (badId(req, res)) return;
  try {
    const r = await buildPayTx(d, String(req.params.id), (req.body as { account?: unknown } | undefined)?.account);
    if (r.ok) return void res.json({ transaction: r.transaction, message: r.message });
    res.status(r.http).json({ message: r.message, code: r.code });
  } catch (err) {
    d.log.error({ err: String(err) }, "pay");
    res.status(500).json({ message: "Something went wrong on our side. Nothing was spent. Please try again.", code: "INTERNAL" });
  }
});

app.post("/mcp", (req: ExpressReq, res: ExpressRes) => {
  void mcpNode(req, res, req.body);
});
// Modern MCP is POST-only; legacy GET/DELETE are answered by the stateless handler too.
app.get("/mcp", (req: ExpressReq, res: ExpressRes) => void mcpNode(req, res));
app.delete("/mcp", (req: ExpressReq, res: ExpressRes) => void mcpNode(req, res));

app.listen(d.env.PORT, () => {
  d.log.info({ port: d.env.PORT }, "nana server listening");
  startKeeper(d);
});
