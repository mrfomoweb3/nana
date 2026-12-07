/** MCP tool `get_leaderboard` (READY.md §3): top 10 Learn players as plain lines + structuredContent. */
import { z } from "zod";
import { chat } from "@nana/copy";
import { getLeaderboard } from "../../services/leaderboard.js";
import { defineTool } from "../define.js";
import { ok } from "../result.js";

export const getLeaderboardTool = defineTool({
  name: "get_leaderboard",
  title: "Learn leaderboard",
  description: "Show the top 10 Learn players ranked by demo-money profit. Nicknames only, no emails or ids.",
  kind: "read",
  widget: "leaderboard-card",
  input: z.object({}),
  async run(_a, { d }) {
    const snap = await getLeaderboard(d, 10);
    const lines = snap.rows.length
      ? [chat.leaderboard.title, ...snap.rows.map((r) => chat.leaderboard.row({ rank: r.rank, name: r.name, pnl: r.pnlText, bets: r.bets, wins: r.wins }))]
      : [chat.leaderboard.empty];
    return ok("learn", lines, {
      asOf: snap.asOf,
      rows: snap.rows.map((r) => ({
        rank: r.rank,
        name: r.name,
        pnl: r.pnl.toString(),
        pnlText: r.pnlText,
        bets: r.bets,
        wins: r.wins,
      })),
    });
  },
});
