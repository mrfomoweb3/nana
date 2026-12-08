/**
 * Profile tools: my_profile (also "create my wallet"), set_nickname, get_sync_code.
 * The profile is the Nana account itself, so it's identical in every chat and on the web dashboard.
 */
import { z } from "zod";
import { chat, utcShort } from "@nana/copy";
import { LearnError } from "../../services/learn.js";
import { createSyncCode, dashboardLink, prettyCode, profileFor, setNickname } from "../../services/profile.js";
import { defineTool, type ToolCtx } from "../define.js";
import { fail, ok } from "../result.js";

const P = chat.profile;

async function profileResult({ d, s }: ToolCtx, extra: string[] = []) {
  const p = await profileFor(d, s);
  const link = await dashboardLink(d, s.userId);
  const rank = p.stats.rank ? P.rank({ rank: p.stats.rank, players: p.stats.players }) : P.unranked;
  const lines = [
    ...extra,
    P.hello({ name: p.nickname }),
    ...(p.wallet.created ? [P.created] : []),
    P.wallet({ address: p.wallet.address, url: p.wallet.explorer }),
    P.money({ balance: p.balanceText, inBets: p.inPositionsText, open: p.openBets }),
    P.record({ bets: p.stats.bets, wins: p.stats.wins, pnl: p.stats.pnlText, rank }),
    p.email ? P.syncedEmail({ email: p.email }) : P.syncedCode,
    P.dashboard({ url: link.url }),
  ];
  return ok("learn", lines, { profile: { ...p, rankText: rank }, dashboard: { url: link.url, expiresAt: link.expiresAt.toISOString() } });
}

export const myProfileTool = defineTool({
  name: "my_profile",
  title: "My Nana profile",
  description:
    "Show the person's Nana profile card: nickname, their practice wallet (made and funded on first use, so this is also how to \"create my wallet\"), demo money, open bets, win record, leaderboard rank, and a one-tap link to their dashboard. The same profile works in every chat and on the web.",
  kind: "read",
  widget: "profile-card",
  input: z.object({}),
  run: (_a, ctx) => profileResult(ctx),
});

export const setNicknameTool = defineTool({
  name: "set_nickname",
  title: "Change my nickname",
  description: "Change the person's nickname (shown in every chat, on the dashboard and on the leaderboard). Up to 20 letters, numbers or emoji. Only when they ask.",
  kind: "write",
  widget: "profile-card",
  input: z.object({ nickname: z.string().min(1).max(40).describe("The new nickname, e.g. Grandma 🌻") }),
  async run(a, ctx) {
    try {
      const nick = await setNickname(ctx.d, ctx.s.userId, a.nickname);
      return profileResult({ ...ctx, s: { ...ctx.s, nickname: nick } }, [P.nickname({ name: nick })]);
    } catch (err) {
      if (err instanceof LearnError) return fail("learn", err.code);
      throw err;
    }
  },
});

export const mySyncCodeTool = defineTool({
  name: "get_sync_code",
  title: "Use my profile somewhere else",
  description:
    "When the person wants the same Nana profile in another chat app (e.g. ChatGPT after Claude) or on the website: give them a one-time 6-character sync code (10 minutes) and the steps. Only the person should see it.",
  kind: "write",
  input: z.object({}),
  async run(_a, { d, s }) {
    const c = await createSyncCode(d, s.userId);
    const code = prettyCode(c.code);
    return ok("learn", [P.code({ code, until: utcShort(c.expiresAt) }), ...P.codeHow], { code, expiresAt: c.expiresAt.toISOString() });
  },
});
