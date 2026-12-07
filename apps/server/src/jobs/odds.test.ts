import { describe, expect, it } from "vitest";
import { buildOddsSamples, clampYesPrice, formatHistoryPoints, truncateToSecond } from "./odds.js";

describe("market odds history", () => {
  it("clamps yes prices into [0, 1]", () => {
    expect(clampYesPrice(-0.1)).toBe(0);
    expect(clampYesPrice(0.51)).toBe(0.51);
    expect(clampYesPrice(1.25)).toBe(1);
  });

  it("truncates sample timestamps to whole seconds", () => {
    const d = new Date(1796537100_987);
    expect(truncateToSecond(d).getTime()).toBe(1796537100_000);
  });

  it("builds batch samples for open markets and skips missing or non-finite values", () => {
    const at = new Date(1796537100_456);
    const open = [
      { id: "sol-1", marketPda: "pda-1" },
      { id: "btc-1", marketPda: "pda-2" },
      { id: "eth-1", marketPda: "pda-3" },
    ];
    const live = new Map([
      ["pda-1", { yesPrice: 0.51 }],
      ["pda-2", { yesPrice: Number.NaN }],
    ]);

    expect(buildOddsSamples(open, live, at)).toEqual([
      { marketId: "sol-1", at: new Date(1796537100_000), yesPrice: "0.510000" },
    ]);
  });

  it("returns points oldest first, deduplicated per second, and capped at the latest 300", () => {
    const rows = Array.from({ length: 305 }, (_, i) => ({
      at: new Date((1796500000 + (304 - i) * 300) * 1000),
      yesPrice: (0.2 + (i % 60) * 0.01).toFixed(4),
    }));
    const pts = formatHistoryPoints(rows, 300);
    expect(pts).toHaveLength(300);
    // Oldest of the latest 300 is index 5 (offset 5 * 300 = 1500s)
    expect(pts[0]?.t).toBe(1796500000 + 5 * 300);
    expect(pts[299]?.t).toBe(1796500000 + 304 * 300);
    for (let i = 1; i < pts.length; i++) {
      expect(pts[i]!.t).toBeGreaterThan(pts[i - 1]!.t);
      expect(pts[i]!.yes).toBeGreaterThanOrEqual(0);
      expect(pts[i]!.yes).toBeLessThanOrEqual(1);
    }
  });

  it("keeps the latest value when two samples fall in the same unix second", () => {
    const pts = formatHistoryPoints([
      { at: new Date(1796537100_100), yesPrice: "0.49" },
      { at: new Date(1796537100_900), yesPrice: "0.51" },
      { at: new Date(1796537400_000), yesPrice: "0.55" },
    ]);
    expect(pts).toEqual([
      { t: 1796537100, yes: 0.51 },
      { t: 1796537400, yes: 0.55 },
    ]);
  });
});
