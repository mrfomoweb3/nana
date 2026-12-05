import { describe, expect, it } from "vitest";
import { makeCandles } from "./__fixtures__/candles.js";
import { planPerp, liquidationPrice } from "./perps.js";
import { edges, effectiveCost, histRising, modelYes, normCdf, probAbove, tauFromHours, verdictFromEdge } from "./probability.js";
import { aggregate, assertFresh, ChartLateError, confidenceOk, parseTvHistory } from "./pyth.js";
import { analyze, brier, momentumLabel, trackRecord, trendLabel } from "./report.js";

describe("normal cdf", () => {
  it("matches known values", () => {
    expect(normCdf(0)).toBeCloseTo(0.5, 7);
    expect(normCdf(1.96)).toBeCloseTo(0.9750021, 6);
    expect(normCdf(-1)).toBeCloseTo(0.1586553, 6);
  });
});

describe("probability (§18.1)", () => {
  const tau = tauFromHours(24);
  it("S=K gives just under 50% (drift term −σ²τ/2)", () => {
    const p = probAbove(100, 100, 0.6, tau);
    expect(p).toBeLessThan(0.5);
    expect(p).toBeGreaterThan(0.49);
    const expected = normCdf((-(0.6 ** 2) / 2) * tau / (0.6 * Math.sqrt(tau)));
    expect(p).toBeCloseTo(expected, 10);
  });
  it("is monotonic increasing in S", () => {
    let prev = 0;
    for (const S of [80, 90, 100, 110, 120]) {
      const p = probAbove(S, 100, 0.6, tau);
      expect(p).toBeGreaterThan(prev);
      prev = p;
    }
  });
  it("more σ or τ pulls an in-the-money call toward 50%", () => {
    expect(probAbove(110, 100, 0.4, tau)).toBeGreaterThan(probAbove(110, 100, 0.8, tau));
    expect(probAbove(110, 100, 0.6, tauFromHours(24))).toBeGreaterThan(probAbove(110, 100, 0.6, tauFromHours(240)));
    // out of the money: more σ / τ raises the chance
    expect(probAbove(90, 100, 0.8, tau)).toBeGreaterThan(probAbove(90, 100, 0.4, tau));
  });
  it("clamps sigma to [0.2, 3]", () => {
    expect(probAbove(110, 100, 0.01, tau)).toBeCloseTo(probAbove(110, 100, 0.2, tau), 12);
    expect(probAbove(110, 100, 10, tau)).toBeCloseTo(probAbove(110, 100, 3, tau), 12);
  });
  it("expired market is 0 or 1", () => {
    expect(probAbove(101, 100, 0.5, 0)).toBe(1);
    expect(probAbove(99, 100, 0.5, 0)).toBe(0);
  });
  it("tilt only with trend and rising |hist|, capped at ±5pp", () => {
    const base = { spot: 100, strike: 100, hoursToClose: 24 * 30, volAnnual: 1.5, macdHist: [0.1, 0.2, 0.3, 0.4] };
    const side = modelYes({ ...base, trend: "sideways" });
    expect(side.tiltApplied).toBe(false);
    const up = modelYes({ ...base, trend: "up" });
    expect(up.tiltApplied).toBe(true);
    expect(up.p - side.p).toBeGreaterThan(0);
    expect(up.p - side.p).toBeLessThanOrEqual(0.05 + 1e-12);
    const down = modelYes({ ...base, trend: "down" });
    expect(side.p - down.p).toBeLessThanOrEqual(0.05 + 1e-12);
    expect(modelYes({ ...base, trend: "up", macdHist: [0.4, 0.3, 0.2, 0.1] }).tiltApplied).toBe(false);
    expect(histRising([-0.1, -0.2, -0.3, -0.4])).toBe(true);
  });
});

describe("fees and verdicts (§6.3)", () => {
  it("effective cost includes the 2% fee", () => {
    expect(effectiveCost(0.49)).toBeCloseTo(0.5, 12);
  });
  it("edge and verdict", () => {
    const e = edges(0.31, 0.4);
    expect(e.yesEdgePp).toBeCloseTo((0.31 - 0.4 / 0.98) * 100, 10);
    expect(e.verdict).toBe("looks_expensive");
    expect(verdictFromEdge(5)).toBe("looks_cheap");
    expect(verdictFromEdge(4.99)).toBe("fair");
    expect(verdictFromEdge(-5)).toBe("looks_expensive");
  });
});

describe("perps guidance (§6.4)", () => {
  it("long plan: stop 1.5 ATR below, tp 2× stop distance", () => {
    const p = planPerp({ direction: "up", entry: 100, atr: 2, collateralUsd: 10, leverage: 2 });
    expect(p.stopPrice).toBeCloseTo(97, 12);
    expect(p.takeProfit).toBeCloseTo(106, 12);
    expect(p.liqPrice).toBeCloseTo(51, 12);
    expect(p.sizeUsd).toBe(20);
    // 20 × 3% + fees 2×20×0.0006
    expect(p.maxLossUsd).toBeCloseTo(0.6 + 0.024, 12);
    expect(p.ok).toBe(true);
  });
  it("short plan mirrors", () => {
    const p = planPerp({ direction: "down", entry: 100, atr: 2, collateralUsd: 10, leverage: 1.5 });
    expect(p.stopPrice).toBeCloseTo(103, 12);
    expect(p.takeProfit).toBeCloseTo(94, 12);
    expect(p.liqPrice).toBeCloseTo(liquidationPrice("down", 100, 1.5), 12);
  });
  it("refuses when stop is within 1 ATR of liquidation; max loss capped at collateral", () => {
    const p = planPerp({ direction: "up", entry: 100, atr: 20, collateralUsd: 10, leverage: 2 });
    expect(p.ok).toBe(false);
    expect(p.reason).toBe("stop_too_close_to_liquidation");
    expect(p.maxLossUsd).toBeLessThanOrEqual(10);
  });
});

describe("report", () => {
  it("labels", () => {
    expect(trendLabel(110, 105, 100, 99)).toBe("up");
    expect(trendLabel(90, 95, 100, 101)).toBe("down");
    expect(trendLabel(100, 105, 100, 99)).toBe("sideways");
    expect(momentumLabel(25)).toBe("oversold");
    expect(momentumLabel(75)).toBe("overbought");
  });
  it("builds a complete BrainReport with market + perps + teach", () => {
    const candles = makeCandles(500, 7, 140, 0.002);
    const now = new Date((candles.at(-1)!.t + 1800) * 1000);
    const r = analyze({
      asset: "SOL",
      timeframe: "1h",
      candles,
      now,
      callId: "c1",
      learn: true,
      market: { marketId: "m1", strike: candles.at(-1)!.c, closesAt: new Date(now.getTime() + 24 * 3600e3).toISOString(), marketYes: 0.4 },
      perps: { collateralUsd: 10, leverage: 1.5 },
    });
    expect(r.plain.length).toBeGreaterThanOrEqual(3);
    expect(r.plain.length).toBeLessThanOrEqual(6);
    expect(r.market!.modelYes).toBeGreaterThan(0);
    expect(r.market!.modelYes).toBeLessThan(1);
    expect(r.market!.effectiveYesCost).toBeCloseTo(0.4 / 0.98, 12);
    expect(r.teach!.length).toBeGreaterThan(0);
    expect(r.disclaimer).toContain("not a promise");
    expect(r.perps).toBeDefined();
    for (const line of r.plain) expect(line.toLowerCase()).not.toContain("you will win");
  });
});

describe("track record (§6.6)", () => {
  it("brier and honest comparison", () => {
    expect(brier(0.7, 1)).toBeCloseTo(0.09, 12);
    const t = trackRecord([
      { modelYes: 0.8, marketYes: 0.6, outcome: 1 },
      { modelYes: 0.2, marketYes: 0.5, outcome: 0 },
    ]);
    expect(t.calls).toBe(2);
    expect(t.brainBeatsMarket).toBe(true);
    expect(t.calibration[8]!.count).toBe(1);
    expect(trackRecord([{ modelYes: 0.9, marketYes: 0.5, outcome: 0 }]).brainBeatsMarket).toBe(false);
  });
});

describe("pyth helpers", () => {
  it("parses TradingView history", () => {
    const c = parseTvHistory({ s: "ok", t: [1, 2], o: [1, 2], h: [2, 3], l: [0.5, 1], c: [1.5, 2.5], v: [10, 20] });
    expect(c).toHaveLength(2);
    expect(parseTvHistory({ s: "no_data" })).toEqual([]);
  });
  it("aggregates 1h to 4h aligned to UTC and drops partial first bucket", () => {
    const base = 4 * 3600 * 1000; // aligned
    const hours = Array.from({ length: 10 }, (_, i) => ({ t: base + 3600 + i * 3600, o: i, h: i + 1, l: i - 1, c: i + 0.5, v: 1 }));
    const a = aggregate(hours, 4 * 3600);
    expect(a[0]!.t).toBe(base + 4 * 3600);
    expect(a[0]!.o).toBe(3);
    expect(a[0]!.c).toBe(6.5);
    expect(a[0]!.h).toBe(7);
    expect(a[0]!.v).toBe(4);
  });
  it("freshness", () => {
    const c = makeCandles(100);
    const now = c.at(-1)!.t + 3600;
    expect(() => assertFresh(c, 3600, now)).not.toThrow();
    expect(() => assertFresh(c, 3600, now + 3 * 3600)).toThrow(ChartLateError);
    expect(() => assertFresh(c.slice(0, 59), 3600, now)).toThrow(ChartLateError);
  });
  it("confidence check", () => {
    expect(confidenceOk({ feedId: "x", price: 100, conf: 0.5, expo: -8, publishTime: 0 })).toBe(true);
    expect(confidenceOk({ feedId: "x", price: 100, conf: 0.51, expo: -8, publishTime: 0 })).toBe(false);
  });
});

describe("free exchange candles", () => {
  it("parses Coinbase rows, sorts oldest first, aggregates 4h and checks freshness", async () => {
    const { fetchExchangeCandles } = await import("./exchanges.js");
    const now = 1_765_000_000; // fixed clock
    const end = Math.floor(now / 3600) * 3600;
    const rows = Array.from({ length: 300 }, (_, i) => {
      const t = end - i * 3600; // newest first, like Coinbase
      return [t, 99, 101, 100, 100 + (i % 3), 10];
    });
    const fake = (async () => new Response(JSON.stringify(rows), { status: 200 })) as unknown as typeof fetch;
    const h1 = await fetchExchangeCandles("SOL", "1h", { now: now * 1000, fetch: fake });
    expect(h1).toHaveLength(300);
    expect(h1[0]!.t).toBeLessThan(h1[1]!.t);
    const h4 = await fetchExchangeCandles("SOL", "4h", { now: now * 1000, fetch: fake });
    expect(h4.length).toBeGreaterThanOrEqual(60);
    expect(h4.every((c) => c.t % (4 * 3600) === 0)).toBe(true);
    const stale = (async () => new Response(JSON.stringify(rows.map((r) => [r[0]! - 86400 * 3, ...r.slice(1)])), { status: 200 })) as unknown as typeof fetch;
    await expect(fetchExchangeCandles("SOL", "1h", { now: now * 1000, fetch: stale })).rejects.toThrow();
  });
});
