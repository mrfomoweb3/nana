/**
 * The dashboard API (/api/me/*): the signed-in person's account, demo money, positions, activity and
 * Learn trades. Auth = Better Auth session cookie on the one public origin. Same services as the MCP tools.
 */
import { Router, type Request as ExpressReq, type Response as ExpressRes } from "express";
import { fromNodeHeaders } from "better-auth/node";
import { z } from "zod";
import { usdToMicro } from "@nana/core";
import { errorText, money, utcShort } from "@nana/copy";
import type { Auth } from "../auth.js";
import type { Deps } from "../deps.js";
import { loadSession, type Session } from "../session.js";
import { listMarkets } from "../services/markets.js";
import { verifyWorld, worldEnabled, worldRequest } from "../services/world.js";
import { createSyncCode, prettyCode, profileFor, setNickname } from "../services/profile.js";
import { LearnError, activity, demoBalance, demoWallet, learnPositions, placeLearnBuy, placeLearnSell, quoteLearnBuy, topUp } from "../services/learn.js";

const learn = (m: bigint) => money(m, "learn");
/** Shares shown to 2 dp, rounded DOWN like the payout, so "Shares" and "You get if right" always agree. */
const shares = (m: bigint) => (Number(m / 10_000n) / 100).toFixed(2);

export function meRouter(d: Deps, auth: Auth): Router {
  const r = Router();

  async function session(req: ExpressReq): Promise<Session | null> {
    const s = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
    return s?.user?.id ? loadSession(d.db, s.user.id) : null;
  }

  /** Wrap a handler: needs a session; LearnError → plain-language 4xx; anything else → 500, nothing spent. */
  const handle = (fn: (s: Session, req: ExpressReq, res: ExpressRes) => Promise<void>) => async (req: ExpressReq, res: ExpressRes) => {
    res.set("Cache-Control", "no-store");
    try {
      const s = await session(req);
      if (!s) return void res.status(401).json({ code: "SIGN_IN" });
      await fn(s, req, res);
    } catch (err) {
      if (err instanceof z.ZodError || (err instanceof Error && err.message === "invalid amount"))
        return void res.status(400).json({ code: "BAD_AMOUNT", message: errorText("BAD_AMOUNT") });
      if (err instanceof LearnError) {
        const vars = Object.fromEntries(Object.entries(err.vars).map(([k, v]) => [k, typeof v === "bigint" ? learn(v) : String(v)]));
        return void res.status(err.code === "INTERNAL" ? 500 : 422).json({ code: err.code, message: errorText(err.code, vars) });
      }
      d.log.error({ err: String(err).slice(0, 300) }, "dashboard api");
      res.status(500).json({ code: "INTERNAL", message: errorText("INTERNAL") });
    }
  };

  r.get("/me", handle(async (s, _req, res) => {
    const p = await profileFor(d, s);
    res.json({
      nickname: s.nickname,
      type: s.type,
      realReady: Boolean(s.realGateAt) && d.env.FEATURE_REAL_MODE && s.type !== "learner_child",
      realAvailable: d.env.FEATURE_REAL_MODE && s.type !== "learner_child",
      demo: { wallet: p.wallet.address, balance: p.balance.toString(), balanceText: p.balanceText, start: d.env.LEARN_START_USDC },
      // Profile (same in every chat): added fields only, the ones above are frozen (READY.md §2).
      profile: {
        synced: p.synced,
        email: p.email,
        memberSince: p.memberSince,
        explorer: p.wallet.explorer,
        inPositions: p.inPositions.toString(),
        inPositionsText: p.inPositionsText,
        openBets: p.openBets,
        stats: { ...p.stats, pnl: p.stats.pnl.toString() },
        human: p.human,
        worldAvailable: worldEnabled(d.env),
      },
    });
  }));

  r.post("/me/nickname", handle(async (s, req, res) => {
    const b = z.object({ nickname: z.string().min(1).max(40) }).strict().safeParse(req.body);
    if (!b.success) return void res.status(400).json({ code: "BAD_NICKNAME", message: errorText("BAD_NICKNAME") });
    res.json({ nickname: await setNickname(d, s.userId, b.data.nickname) });
  }));

  r.post("/me/sync-code", handle(async (s, _req, res) => {
    const c = await createSyncCode(d, s.userId);
    res.json({ code: prettyCode(c.code), expiresAt: c.expiresAt.toISOString(), expiresText: utcShort(c.expiresAt) });
  }));

  /** World ID: a signed request for IDKit (GET), then the proof from World App (POST). See services/world.ts. */
  r.get("/me/world", handle(async (s, _req, res) => {
    res.json(worldRequest(d.env, s.userId));
  }));

  r.post("/me/world", handle(async (s, req, res) => {
    const v = await verifyWorld(d, s.userId, req.body);
    res.json({ human: true, verifiedAt: v.verifiedAt.toISOString() });
  }));

  r.get("/me/positions", handle(async (s, _req, res) => {
    const ps = await learnPositions(d, s.userId);
    res.json(
      ps.map((p) => ({
        ...p,
        shares: shares(p.shares),
        cost: p.cost.toString(),
        value: p.value.toString(),
        costText: learn(p.cost),
        valueText: learn(p.value),
        pnlText: learn(p.value - p.cost),
        pnlUp: p.value >= p.cost,
        closesText: utcShort(new Date(p.closesAt)),
      })),
    );
  }));

  r.get("/me/activity", handle(async (s, _req, res) => {
    const rows = await activity(d, s.userId);
    res.json(
      rows.map((t) => ({
        id: t.id,
        mode: t.mode,
        question: t.question,
        side: t.side,
        kind: t.kind === "claim" ? "claim" : t.usdcIn >= 0n ? "buy" : "sell",
        amountText: learn(t.usdcIn >= 0n ? t.usdcIn : -t.usdcIn),
        shares: shares(t.sharesOut >= 0n ? t.sharesOut : -t.sharesOut),
        feeText: learn(t.fee),
        txSig: t.txSig,
        explorer: `https://solscan.io/tx/${t.txSig}?cluster=${t.mode === "learn" ? "devnet" : "mainnet-beta"}`,
        at: t.createdAt.toISOString(),
      })),
    );
  }));

  /** Open Learn markets with live odds. */
  r.get("/me/markets", handle(async (_s, _req, res) => {
    const rows = await listMarkets(d, "devnet", { limit: 20 });
    res.json(
      rows.map(({ row, live }) => ({
        id: row.id,
        question: row.question,
        asset: row.asset,
        yes: live ? live.yesPrice : null,
        closesAt: row.closesAt.toISOString(),
        closesText: utcShort(row.closesAt),
        yesMeans: row.yesMeans,
        noMeans: row.noMeans,
      })),
    );
  }));

  const tradeBody = z.object({ marketId: z.string().min(1).max(80), side: z.enum(["yes", "no"]), amountUsd: z.union([z.number(), z.string()]) }).strict();

  r.post("/me/quote", handle(async (s, req, res) => {
    const b = tradeBody.parse(req.body);
    const q = await quoteLearnBuy(d, s.userId, b.marketId, b.side, usdToMicro(b.amountUsd));
    res.json({ ...q, amountIn: q.amountIn.toString(), fee: q.fee.toString(), sharesOut: shares(q.sharesOut), payText: learn(q.amountIn), feeText: learn(q.fee), ifRightText: learn((q.sharesOut / 10_000n) * 10_000n), mostLoseText: learn(q.amountIn) });
  }));

  r.post("/me/buy", handle(async (s, req, res) => {
    const b = tradeBody.parse(req.body);
    const t = await placeLearnBuy(d, s.userId, b.marketId, b.side, usdToMicro(b.amountUsd));
    res.json({ ok: true, sig: t.sig, explorer: `https://solscan.io/tx/${t.sig}?cluster=devnet`, shares: shares(t.sharesOut), payText: learn(t.amountIn), balanceText: learn(t.balanceAfter) });
  }));

  r.post("/me/sell", handle(async (s, req, res) => {
    const b = z.object({ marketId: z.string().min(1).max(80), side: z.enum(["yes", "no"]), shares: z.union([z.literal("all"), z.number(), z.string()]) }).strict().parse(req.body);
    const t = await placeLearnSell(d, s.userId, b.marketId, b.side, b.shares === "all" ? "all" : usdToMicro(b.shares));
    res.json({ ok: true, sig: t.sig, explorer: `https://solscan.io/tx/${t.sig}?cluster=devnet`, receivedText: learn(t.sharesOut), balanceText: learn(t.balanceAfter) });
  }));

  r.post("/me/topup", handle(async (s, _req, res) => {
    const t = await topUp(d, s.userId);
    res.json({ addedText: learn(t.added), sig: t.sig });
  }));

  return r;
}
