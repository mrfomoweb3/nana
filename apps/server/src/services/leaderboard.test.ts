import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { formatSignedLearn, leaderboardDisplayName, rankLeaderboard, type LeaderboardPositionRow } from "./leaderboard.js";

const pos = (overrides: Partial<LeaderboardPositionRow> & Pick<LeaderboardPositionRow, "userId">): LeaderboardPositionRow => ({
  userType: "adult",
  nickname: "Player",
  marketId: "m-1",
  side: "yes",
  hasBuy: true,
  cost: 5_000_000n,
  sold: 0n,
  paid: 0n,
  marketStatus: "open",
  marketOutcome: null,
  ...overrides,
});

describe("leaderboard", () => {
  it("computes Learn profit (paid + sold - cost), bets, wins and ranks highest first", () => {
    const guestId = "00000000-0000-4000-8000-000000000002";
    const expectedGuest = `Guest ${createHash("sha256").update(guestId).digest("hex").slice(0, 4)}`;

    const rows = rankLeaderboard([
      // Grandma: 3 bets, 2 wins, net +4,723,954 micro-units (+4.72 demo dollars)
      pos({ userId: "u-grandma", nickname: "Grandma 🌻", marketId: "m-1", side: "yes", cost: 5_000_000n, paid: 9_723_954n, marketStatus: "resolved", marketOutcome: "yes" }),
      pos({ userId: "u-grandma", nickname: "Grandma 🌻", marketId: "m-2", side: "no", cost: 5_000_000n, paid: 10_000_000n, marketStatus: "resolved", marketOutcome: "no" }),
      pos({ userId: "u-grandma", nickname: "Grandma 🌻", marketId: "m-3", side: "yes", cost: 5_000_000n, paid: 0n, marketStatus: "resolved", marketOutcome: "no" }),
      // Guest: 1 bet, sold early for +1.50 demo dollars on an open market
      pos({ userId: guestId, userType: "guest", nickname: "Guest", marketId: "m-1", side: "no", cost: 5_000_000n, sold: 6_500_000n, paid: 0n, marketStatus: "open", marketOutcome: null }),
      // Loser: 1 bet, lost -5 demo dollars
      pos({ userId: "u-loser", nickname: "Learner One", marketId: "m-1", side: "no", cost: 5_000_000n, paid: 0n, marketStatus: "resolved", marketOutcome: "yes" }),
    ]);

    expect(rows).toEqual([
      { rank: 1, name: "Grandma 🌻", pnl: 4_723_954n, pnlText: "+4.72 demo dollars", bets: 3, wins: 2 },
      { rank: 2, name: expectedGuest, pnl: 1_500_000n, pnlText: "+1.50 demo dollars", bets: 1, wins: 0 },
      { rank: 3, name: "Learner One", pnl: -5_000_000n, pnlText: "-5 demo dollars", bets: 1, wins: 0 },
    ]);
  });

  it("excludes users with zero bets", () => {
    const rows = rankLeaderboard([
      pos({ userId: "u-no-buy", nickname: "Ghost", hasBuy: false, cost: 0n, paid: 10_000_000n, marketStatus: "resolved", marketOutcome: "yes" }),
      pos({ userId: "u-real", nickname: "Active", hasBuy: true, cost: 2_000_000n, paid: 0n }),
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.name).toBe("Active");
  });

  it("breaks ties by wins, then bets, then deterministically by user id", () => {
    const rows = rankLeaderboard([
      pos({ userId: "u-b", nickname: "Beta", marketId: "m-1", cost: 5_000_000n, sold: 5_000_000n, marketStatus: "open" }),
      pos({ userId: "u-a", nickname: "Alpha", marketId: "m-1", cost: 5_000_000n, paid: 5_000_000n, marketStatus: "resolved", marketOutcome: "yes" }),
      pos({ userId: "u-c", nickname: "Gamma", marketId: "m-1", cost: 2_000_000n, sold: 2_000_000n, marketStatus: "open" }),
      pos({ userId: "u-c", nickname: "Gamma", marketId: "m-2", cost: 3_000_000n, sold: 3_000_000n, marketStatus: "open" }),
    ]);
    // All have 0n PnL: Alpha (1 win) > Gamma (0 wins, 2 bets) > Beta (0 wins, 1 bet)
    expect(rows.map((r) => r.name)).toEqual(["Alpha", "Gamma", "Beta"]);
  });

  it("respects the requested row limit", () => {
    const input = Array.from({ length: 25 }, (_, i) =>
      pos({ userId: `u-${String(i).padStart(2, "0")}`, nickname: `User ${i}`, cost: 1_000_000n, paid: BigInt(i + 1) * 1_000_000n, marketStatus: "resolved", marketOutcome: "yes" }),
    );
    const top20 = rankLeaderboard(input, 20);
    const top10 = rankLeaderboard(input, 10);
    expect(top20).toHaveLength(20);
    expect(top20[0]?.rank).toBe(1);
    expect(top20[0]?.name).toBe("User 24");
    expect(top20[19]?.rank).toBe(20);
    expect(top10).toHaveLength(10);
    expect(top10[9]?.rank).toBe(10);
  });

  it("deduplicates bets and wins on the same market and side while summing pnl", () => {
    const rows = rankLeaderboard([
      pos({ userId: "u-1", nickname: "Repeat", marketId: "m-1", side: "yes", cost: 2_000_000n, paid: 4_000_000n, marketStatus: "resolved", marketOutcome: "yes" }),
      pos({ userId: "u-1", nickname: "Repeat", marketId: "m-1", side: "yes", cost: 3_000_000n, paid: 6_000_000n, marketStatus: "resolved", marketOutcome: "yes" }),
    ]);
    expect(rows).toEqual([{ rank: 1, name: "Repeat", pnl: 5_000_000n, pnlText: "+5 demo dollars", bets: 1, wins: 1 }]);
  });

  it("formats display names safely for guests and sanitizes nicknames", () => {
    const id = "123e4567-e89b-12d3-a456-426614174000";
    const guest = leaderboardDisplayName(id, "guest", "ignored@example.com");
    expect(guest).toMatch(/^Guest [0-9a-f]{4}$/);
    expect(guest).not.toContain(id);
    expect(guest).not.toContain("@");

    expect(leaderboardDisplayName(id, "adult", "Grandma 🌻")).toBe("Grandma 🌻");
    expect(leaderboardDisplayName(id, "adult", "   ")).toBe("Learner");
    expect(leaderboardDisplayName(id, "adult", "alice@example.com")).not.toContain("@");
  });

  it("formats signed Learn amounts cleanly without +/-0", () => {
    expect(formatSignedLearn(4_723_954n)).toBe("+4.72 demo dollars");
    expect(formatSignedLearn(1_000_000n)).toBe("+1 demo dollar");
    expect(formatSignedLearn(-5_000_000n)).toBe("-5 demo dollars");
    expect(formatSignedLearn(0n)).toBe("0 demo dollars");
    expect(formatSignedLearn(4_999n)).toBe("0 demo dollars");
    expect(formatSignedLearn(-4_999n)).toBe("0 demo dollars");
  });
});
