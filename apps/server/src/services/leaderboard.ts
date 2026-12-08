/**
 * Public Learn leaderboard (READY.md §2.1): top users ranked by Learn profit
 * (paid + sold - cost over all Learn trades, matching learnResults in services/learn.ts).
 * Only users with at least 1 bet are included. Never exposes emails or raw user ids.
 */
import { createHash } from "node:crypto";
import { sanitizeNickname, type AccountType } from "@nana/core";
import { money } from "@nana/copy";
import { and, eq, isNull, markets, sql, trades, users } from "@nana/db";
import type { Deps } from "../deps.js";

export type LeaderboardPositionRow = {
  userId: string;
  userType: AccountType;
  nickname: string;
  marketId: string | null;
  side: string;
  hasBuy: boolean;
  cost: bigint;
  sold: bigint;
  paid: bigint;
  marketStatus: string | null;
  marketOutcome: string | null;
};

export type LeaderboardRow = {
  rank: number;
  name: string;
  pnl: bigint;
  pnlText: string;
  bets: number;
  wins: number;
};

export type LeaderboardSnapshot = {
  asOf: string;
  rows: LeaderboardRow[];
};

/** Public display name: nickname for accounts, "Guest <4 hex>" for guests. Never exposes emails or ids. */
export function leaderboardDisplayName(userId: string, userType: AccountType, nickname: string): string {
  if (userType === "guest") {
    const tag = createHash("sha256").update(userId).digest("hex").slice(0, 4);
    return `Guest ${tag}`;
  }
  return sanitizeNickname(nickname) ?? "Learner";
}

/** Signed Learn profit string, e.g. "+4.72 demo dollars", "-5 demo dollars", "0 demo dollars". */
export function formatSignedLearn(micro: bigint): string {
  const abs = micro < 0n ? -micro : micro;
  if (abs < 5_000n) return money(0n, "learn");
  return micro > 0n ? `+${money(micro, "learn")}` : money(micro, "learn");
}

/** Pure ranking logic: aggregates per-(user, market, side) Learn rows into top N ranked entries. */
export function rankLeaderboard(positions: readonly LeaderboardPositionRow[], limit = 20): LeaderboardRow[] {
  return rankAll(positions)
    .slice(0, Math.max(0, limit))
    .map((u, i) => ({
      rank: i + 1,
      name: leaderboardDisplayName(u.userId, u.userType, u.nickname),
      pnl: u.pnl,
      pnlText: formatSignedLearn(u.pnl),
      bets: u.bets,
      wins: u.wins,
    }));
}

/** Every ranked player (with ids, server-side only), best first. */
function rankAll(positions: readonly LeaderboardPositionRow[]) {
  const byUser = new Map<
    string,
    { userId: string; userType: AccountType; nickname: string; pnl: bigint; bets: number; wins: number; seenBets: Set<string>; seenWins: Set<string> }
  >();

  for (const p of positions) {
    let agg = byUser.get(p.userId);
    if (!agg) {
      agg = {
        userId: p.userId,
        userType: p.userType,
        nickname: p.nickname,
        pnl: 0n,
        bets: 0,
        wins: 0,
        seenBets: new Set<string>(),
        seenWins: new Set<string>(),
      };
      byUser.set(p.userId, agg);
    }

    agg.pnl += p.paid + p.sold - p.cost;

    if (p.hasBuy && p.marketId && (p.side === "yes" || p.side === "no")) {
      const key = `${p.marketId}:${p.side}`;
      if (!agg.seenBets.has(key)) {
        agg.seenBets.add(key);
        agg.bets += 1;
      }
      if (p.marketStatus === "resolved" && p.marketOutcome === p.side && !agg.seenWins.has(key)) {
        agg.seenWins.add(key);
        agg.wins += 1;
      }
    }
  }

  return [...byUser.values()]
    .filter((u) => u.bets > 0)
    .sort((a, b) => {
      if (b.pnl !== a.pnl) return b.pnl > a.pnl ? 1 : -1;
      if (b.wins !== a.wins) return b.wins - a.wins;
      if (b.bets !== a.bets) return b.bets - a.bets;
      return a.userId.localeCompare(b.userId);
    });
}

/** Query Postgres and return the top `limit` Learn leaderboard entries. */
export async function getLeaderboard(d: Deps, limit = 20): Promise<LeaderboardSnapshot> {
  return { asOf: d.now().toISOString(), rows: rankLeaderboard(await loadPositions(d), limit) };
}

/** One person's own numbers and place on the board (rank null until their first bet). For the profile. */
export async function leaderboardStanding(d: Deps, userId: string): Promise<{ bets: number; wins: number; pnl: bigint; pnlText: string; rank: number | null; players: number }> {
  const all = rankAll(await loadPositions(d));
  const i = all.findIndex((u) => u.userId === userId);
  const me = i >= 0 ? all[i]! : null;
  return { bets: me?.bets ?? 0, wins: me?.wins ?? 0, pnl: me?.pnl ?? 0n, pnlText: formatSignedLearn(me?.pnl ?? 0n), rank: me ? i + 1 : null, players: all.length };
}

async function loadPositions(d: Deps): Promise<LeaderboardPositionRow[]> {
  const rows = await d.db
    .select({
      userId: trades.userId,
      userType: users.type,
      nickname: users.nickname,
      marketId: trades.marketId,
      side: trades.side,
      hasBuy: sql<boolean>`bool_or(${trades.kind} = 'buy')`,
      cost: sql<string>`coalesce(sum(case when ${trades.kind} = 'buy' then ${trades.usdcIn} else 0 end), 0)`,
      sold: sql<string>`coalesce(sum(case when ${trades.kind} = 'sell' then -${trades.usdcIn} else 0 end), 0)`,
      paid: sql<string>`coalesce(sum(case when ${trades.kind} = 'claim' then -${trades.usdcIn} else 0 end), 0)`,
      marketStatus: markets.status,
      marketOutcome: markets.outcome,
    })
    .from(trades)
    .innerJoin(users, eq(users.id, trades.userId))
    .leftJoin(markets, eq(markets.id, trades.marketId))
    .where(and(eq(trades.mode, "learn"), isNull(users.deletedAt)))
    .groupBy(trades.userId, users.type, users.nickname, trades.marketId, trades.side, markets.status, markets.outcome);

  return rows.map((r) => ({
    userId: r.userId,
    userType: r.userType,
    nickname: r.nickname,
    marketId: r.marketId,
    side: r.side,
    hasBuy: Boolean(r.hasBuy),
    cost: BigInt(r.cost),
    sold: BigInt(r.sold),
    paid: BigInt(r.paid),
    marketStatus: r.marketStatus,
    marketOutcome: r.marketOutcome,
  }));
}
