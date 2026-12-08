/**
 * The PRD's chat tools (§6): explain_market, quote_bet, create_trade_link, get_positions, claim_winnings,
 * get_learn_money. All Learn mode (demo money, Solana devnet). The AI never places a trade: create_trade_link
 * returns a link and the person confirms on that page.
 */
import { randomUUID } from "node:crypto";
import type { CallToolResult } from "@modelcontextprotocol/server";
import { z } from "zod";
import { LIMITS, type Asset } from "@nana/config";
import { analyze, ChartLateError, liquidationPrice, type Candle } from "@nana/brain";
import { usdToMicro } from "@nana/core";
import { brainLines, chat, money, NO_CHART_FOR_EVENT, NOT_ADVICE, odds, shares, utcShort } from "@nana/copy";
import { brainCalls } from "@nana/db";
import { spotPrice } from "../../jobs/price-market.js";
import { claimForUser, demoBalance, demoWallet, LearnError, learnPositions, learnResults, quoteLearnBuy, topUp } from "../../services/learn.js";
import { fetchLive, getMarketRow, summarize } from "../../services/markets.js";
import { confirmLearnIntent, createLearnIntent, quoteRows, requoteIntent } from "../../services/trade-links.js";
import { defineTool, type ToolCtx } from "../define.js";
import { fail, ok } from "../result.js";
import { candlesFor } from "./chart.js";

const learn = (m: bigint) => money(m, "learn");
const amountArg = z.union([z.number(), z.string()]).describe("Demo dollars, e.g. 5 or 2.50");
const sideArg = z.enum(["yes", "no"]).describe("yes or no");
const marketArg = z.string().min(1).max(80).describe("Nana market id from list_markets");

/** LearnError → plain-language tool error; bad amounts → BAD_AMOUNT. Anything else bubbles up to define.ts. */
async function guard(fn: () => Promise<CallToolResult>): Promise<CallToolResult> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof LearnError) return fail("learn", err.code, err.vars);
    if (err instanceof Error && err.message === "invalid amount") return fail("learn", "BAD_AMOUNT");
    throw err;
  }
}

export const explainMarketTool = defineTool({
  name: "explain_market",
  title: "Explain a market",
  description:
    "Plain-English read of one price market: the live Pyth price vs the line, time left, trend, how far the coin usually moves before the close, and the chart's chance vs the market's odds. Numbers are computed in code. Repeat them exactly. Not a promise and not financial advice.",
  kind: "read",
  input: z.object({ market_id: marketArg }),
  async run(a, { d, s }: ToolCtx) {
    const row = await getMarketRow(d, a.market_id);
    if (!row || (row.network !== "devnet" && s.type === "learner_child")) return fail("learn", "NOT_FOUND");
    const mode = row.network === "mainnet" ? "real" : "learn";
    if (row.kind !== "price" || !row.asset || row.strike === null) return ok(mode, [NO_CHART_FOR_EVENT], { market: { id: row.id, question: row.question }, noChart: true });
    const asset = row.asset as Asset;
    const strike = Number(row.strike);
    const live = (await fetchLive(d, row.network, [row.marketPda])).get(row.marketPda);
    if (!live) return fail(mode, "RPC_BUSY");

    let candles: Candle[] | null;
    try {
      candles = await candlesFor(d, asset, "1h");
    } catch (err) {
      if (!(err instanceof ChartLateError)) throw err;
      candles = null;
    }
    // "Now" is Pyth's price (the feed that settles the market): it becomes the close of the current hourly candle.
    let pyth: number | null = null;
    try {
      pyth = await spotPrice(d, row.network, asset);
    } catch (err) {
      d.log.warn({ err: String(err).slice(0, 200) }, "explain: pyth price unavailable, using candles");
    }
    const stopped = d.now().getTime() >= row.closesAt.getTime() - LIMITS.tradeCutoffMs;
    const minutes = Math.max(0, (row.closesAt.getTime() - d.now().getTime()) / 60_000);

    // No candles: an honest Pyth-only read (price, line, time left, market odds), no trend or chart chance.
    if (!candles) {
      if (pyth === null) return fail(mode, "CHART_LATE");
      return ok(mode, [chat.explain.now(asset, pyth, strike, minutes), chat.explain.noChart(odds(live.yesPrice)), ...(stopped ? [chat.explain.closed] : []), NOT_ADVICE], {
        market: summarize(row, live),
        price: { source: "pyth", value: pyth, strike, minutesLeft: Math.round(minutes), typicalMove: null },
        read: null,
        notAdvice: NOT_ADVICE,
      });
    }
    const last = candles.at(-1);
    if (pyth !== null && last) candles = [...candles.slice(0, -1), { ...last, c: pyth, h: Math.max(last.h, pyth), l: Math.min(last.l, pyth) }];

    const now = d.now();
    const callId = randomUUID();
    const report = analyze({
      asset,
      timeframe: "1h",
      candles,
      now,
      callId,
      learn: true,
      market: { marketId: row.id, strike, closesAt: row.closesAt.toISOString(), marketYes: live.yesPrice },
    });
    await d.db.insert(brainCalls).values({
      id: callId,
      userId: s.userId,
      asset,
      timeframe: "1h",
      marketId: row.id,
      modelYes: report.market ? String(report.market.modelYes) : null,
      marketYes: report.market ? String(report.market.marketYes) : null,
      report,
    });

    const minutesLeft = Math.max(0, (row.closesAt.getTime() - now.getTime()) / 60_000);
    // One standard deviation of the price over the time left, from the brain's annualised volatility.
    const move = report.price * report.volAnnual * Math.sqrt(minutesLeft / 525_600);
    const lines = [
      chat.explain.now(asset, report.price, strike, minutesLeft),
      `${brainLines.trend(asset, "1h", report.trend)} ${chat.explain.move(asset, minutesLeft, move)}`,
      ...(report.market ? [brainLines.marketVsChart(odds(report.market.marketYes), odds(report.market.modelYes), report.market.verdict)] : []),
      ...(stopped ? [chat.explain.closed] : []),
      NOT_ADVICE,
    ];
    return ok(mode, lines, {
      market: summarize(row, live),
      price: { source: pyth !== null ? "pyth" : "exchange", value: report.price, strike, minutesLeft: Math.round(minutesLeft), typicalMove: move },
      read: { trend: report.trend, rsi: report.rsi, volAnnual: report.volAnnual, chartYes: report.market?.modelYes ?? null, marketYes: live.yesPrice, verdict: report.market?.verdict ?? null },
      notAdvice: NOT_ADVICE,
    });
  },
});

export const quoteBetTool = defineTool({
  name: "quote_bet",
  title: "Quote a bet",
  description: "Exact numbers for a demo-money bet (simulated on Solana devnet): fee, shares, what you get if right, what you lose if wrong, and price impact. Places nothing.",
  kind: "read",
  input: z.object({ market_id: marketArg, side: sideArg, amount: amountArg }),
  run: (a, { d, s }) =>
    guard(async () => {
      const amountIn = usdToMicro(a.amount);
      const q = await quoteLearnBuy(d, s.userId, a.market_id, a.side, amountIn);
      const row = (await getMarketRow(d, a.market_id))!;
      const live = (await fetchLive(d, "devnet", [row.marketPda])).get(row.marketPda);
      const pool = live ? (a.side === "yes" ? live.yesPrice : 1 - live.yesPrice) : null;
      const exFee = Number(amountIn - q.fee) / Number(q.sharesOut);
      const impactPct = pool ? Math.max(0, (exFee / pool - 1) * 100) : 0;
      const ifRight = learn((q.sharesOut / 10_000n) * 10_000n);
      return ok("learn", chat.quote({ side: a.side, pay: learn(amountIn), fee: learn(q.fee), ifRight, shares: shares(q.sharesOut), impactPct }), {
        quote: { marketId: a.market_id, question: q.question, side: a.side, amountIn, fee: q.fee, sharesOut: q.sharesOut, ifRight: (q.sharesOut / 10_000n) * 10_000n, mostLose: amountIn, priceImpactPct: Math.round(impactPct * 10) / 10 },
      });
    }),
});

export const createTradeLinkTool = defineTool({
  name: "create_trade_link",
  title: "Make a bet link",
  description:
    "When the person asks to bet (\"put 5 on yes\"), show a bet card in the chat: the bet in plain words, a fresh price check and a Confirm button that only the person can press. Also returns a link to the same check on the web, for apps that can't show the card. This never places the bet itself.",
  kind: "write",
  widget: "quote-card",
  input: z.object({ market_id: marketArg, side: sideArg, amount: amountArg }),
  run: (a, { d, s }) =>
    guard(async () => {
      const amountIn = usdToMicro(a.amount);
      const r = await createLearnIntent(d, s.userId, a.market_id, a.side, amountIn);
      const ifRight = learn((r.quote.sharesOut / 10_000n) * 10_000n);
      const summary = chat.linkSummary({ side: a.side, pay: learn(amountIn), question: r.market.question, ifRight });
      return ok("learn", chat.link({ url: r.url, summary, until: utcShort(r.expiresAt) }), {
        link: { url: r.url, intentId: r.id, expiresAt: r.expiresAt.toISOString() },
        bet: { marketId: a.market_id, question: r.market.question, side: a.side, amountIn, fee: r.quote.fee, sharesOut: r.quote.sharesOut, ifRight: (r.quote.sharesOut / 10_000n) * 10_000n, mostLose: amountIn, closesAt: r.market.closesAt.toISOString(), yesMeans: r.market.yesMeans, noMeans: r.market.noMeans },
        rows: quoteRows(amountIn, r.quote.fee, r.quote.sharesOut),
      });
    }),
});

const intentArg = z.string().uuid().describe("Intent id from create_trade_link");

/** In-chat card only (MCP Apps visibility ["app"]): fresh numbers when the card opens. */
export const tradeLinkQuoteTool = defineTool({
  name: "trade_link_quote",
  title: "Re-check a bet",
  description: "Used by the bet card to re-check the price before the person confirms. Not for the assistant.",
  kind: "read",
  appOnly: true,
  input: z.object({ intent_id: intentArg }),
  run: (a, { d, s }) =>
    guard(async () => {
      const q = await requoteIntent(d, a.intent_id, s.userId);
      return ok("learn", [chat.card.checked], { intentId: a.intent_id, quote: q });
    }),
});

/** In-chat card only: the person's tap on Confirm. Same rules as /t/:id (2% move check, one use, own bet only). */
export const tradeLinkConfirmTool = defineTool({
  name: "trade_link_confirm",
  title: "Confirm a bet",
  description: "Pressed by the person on the bet card. Never call this yourself: only the person's tap places a bet.",
  kind: "write",
  appOnly: true,
  input: z.object({ intent_id: intentArg, seen_shares: z.string().regex(/^\d{1,20}$/).optional().describe("Shares the card showed, micro-units") }),
  run: (a, { d, s }) =>
    guard(async () => {
      const r = await confirmLearnIntent(d, a.intent_id, a.seen_shares ? BigInt(a.seen_shares) : null, s.userId);
      if (!r.ok) return ok("learn", [chat.card.moved], { intentId: a.intent_id, moved: true, quote: r.quote });
      return ok("learn", [chat.card.done({ shares: r.sharesText, url: r.explorer })], { intentId: a.intent_id, done: true, sig: r.sig, explorer: r.explorer, sharesText: r.sharesText });
    }),
});

export const getPositionsTool = defineTool({
  name: "get_positions",
  title: "My bets",
  description: "Answers \"did I win?\": open bets with their value now, and finished bets with the result, the payout, the Pyth price that settled it and the transaction proof.",
  kind: "read",
  input: z.object({}),
  run: (_a, { d, s }) =>
    guard(async () => {
      const [open, done] = await Promise.all([learnPositions(d, s.userId), learnResults(d, s.userId, 10)]);
      const active = open.filter((p) => p.status === "open" || p.status === "closed");
      const p = chat.positions;
      const lines = active.length
        ? active.map((x) => p.open({ side: x.side, question: x.question, shares: shares(x.shares), value: learn(x.value), cost: learn(x.cost) }))
        : [p.none];
      if (done.length) {
        lines.push(p.resultsTitle);
        for (const r of done.slice(0, 5)) {
          const proof = r.evidence ? p.proof({ price: r.evidence.price, strike: r.evidence.strike, time: utcShort(new Date(r.closesAt)) }) : "";
          const sig = r.claimSig ?? r.resolveSig;
          const tail = sig ? ` ${p.tx(`https://solscan.io/tx/${sig}?cluster=devnet`)}` : "";
          if (r.status === "won") lines.push(p.won({ side: r.side, question: r.question, paid: learn(r.paid), pnl: `${r.pnl >= 0n ? "+" : ""}${learn(r.pnl)}`, proof: proof + tail }));
          else if (r.status === "lost") lines.push(p.lost({ side: r.side, question: r.question, cost: learn(r.cost - r.sold), proof: proof + tail }));
          else lines.push(p.waiting({ side: r.side, question: r.question }));
        }
      }
      return ok("learn", lines, {
        open: active.map((x) => ({ ...x, sharesText: shares(x.shares) })),
        results: done.map((r) => ({
          ...r,
          claimUrl: r.claimSig ? `https://solscan.io/tx/${r.claimSig}?cluster=devnet` : null,
          resolveUrl: r.resolveSig ? `https://solscan.io/tx/${r.resolveSig}?cluster=devnet` : null,
        })),
      });
    }),
});

export const claimWinningsTool = defineTool({
  name: "claim_winnings",
  title: "Collect winnings",
  description: "Winnings are paid automatically when a market settles. This checks for anything missed and pays it to the person's practice wallet. Safe to repeat.",
  kind: "write",
  input: z.object({}),
  run: (_a, { d, s }) =>
    guard(async () => {
      const paid = await claimForUser(d, s.userId);
      const lines = paid.length ? paid.map((x) => chat.claim.paid({ amount: learn(x.received), question: x.question })) : [chat.claim.none];
      return ok("learn", lines, { paid: paid.map((x) => ({ ...x, url: `https://solscan.io/tx/${x.sig}?cluster=devnet` })) });
    }),
});

export const learnMoneyTool = defineTool({
  name: "get_learn_money",
  title: "Top up demo money",
  description: "Bring the person's demo money back to the starting amount (once a day).",
  kind: "write",
  input: z.object({}),
  run: (_a, { d, s }) =>
    guard(async () => {
      const t = await topUp(d, s.userId);
      const { keypair } = await demoWallet(d, s.userId);
      const have = await demoBalance(d, keypair.publicKey);
      return ok("learn", [t.added > 0n ? chat.topUp.done(learn(t.added)) : chat.topUp.full(learn(have))], { added: t.added, balance: have, sig: t.sig });
    }),
});

export const perpCheckTool = defineTool({
  name: "perp_check",
  title: "Perps liquidation check",
  description:
    "Calculator only (opens nothing): for a long or short on SOL, BTC or ETH at some leverage, where it would be liquidated from the live Pyth price, how big a move that is, and how that compares with a normal day's move.",
  kind: "read",
  input: z.object({
    asset: z.enum(["SOL", "BTC", "ETH"]).describe("Which coin"),
    direction: z.enum(["long", "short"]).describe("long = betting it goes up; short = betting it goes down"),
    leverage: z.number().min(1.1).max(50).describe("Leverage, e.g. 3 for 3x"),
  }),
  async run(a, { d }) {
    let entry: number;
    try {
      entry = await spotPrice(d, "devnet", a.asset);
    } catch {
      return fail("learn", "CHART_LATE");
    }
    const long = a.direction === "long";
    const liq = liquidationPrice(long ? "up" : "down", entry, a.leverage);
    const pct = (Math.abs(entry - liq) / entry) * 100;
    let dayPct: number | null = null;
    try {
      const candles = await candlesFor(d, a.asset, "1h");
      const report = analyze({ asset: a.asset, timeframe: "1h", candles, now: d.now(), callId: "perp-check", learn: true });
      dayPct = (report.volAnnual / Math.sqrt(365)) * 100;
    } catch (err) {
      if (!(err instanceof ChartLateError)) throw err;
    }
    const p = chat.perp;
    const lines = [
      `${p.lead({ asset: a.asset, long, leverage: a.leverage, entry })} ${p.liq({ liq, pct, long })}`,
      ...(dayPct ? [p.day({ asset: a.asset, dayPct, days: pct / dayPct })] : []),
      p.note,
      NOT_ADVICE,
    ];
    return ok("learn", lines, { perp: { asset: a.asset, direction: a.direction, leverage: a.leverage, entry, liquidationPrice: liq, movePct: pct, dayMovePct: dayPct, calculatorOnly: true } });
  },
});
