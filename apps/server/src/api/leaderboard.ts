/** Public Learn leaderboard route (READY.md §2.1): GET /api/leaderboard, no sign-in, 30s cache. */
import { Router, type Request as ExpressReq, type Response as ExpressRes } from "express";
import { errorText } from "@nana/copy";
import type { Deps } from "../deps.js";
import { getLeaderboard } from "../services/leaderboard.js";

export function leaderboardRouter(d: Deps): Router {
  const r = Router();

  r.get("/leaderboard", async (_req: ExpressReq, res: ExpressRes) => {
    res.set("Cache-Control", "public, max-age=30");
    try {
      const snap = await getLeaderboard(d, 20);
      res.json({
        asOf: snap.asOf,
        rows: snap.rows.map((row) => ({
          rank: row.rank,
          name: row.name,
          pnl: row.pnl.toString(),
          pnlText: row.pnlText,
          bets: row.bets,
          wins: row.wins,
        })),
      });
    } catch (err) {
      d.log.error({ err: String(err).slice(0, 300) }, "leaderboard");
      res.status(500).json({ code: "INTERNAL", message: errorText("INTERNAL") });
    }
  });

  return r;
}
