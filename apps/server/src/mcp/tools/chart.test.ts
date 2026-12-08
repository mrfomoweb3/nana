import { describe, expect, it } from "vitest";
import { analyze, type Candle } from "@nana/brain";
import { chartPayload } from "./chart.js";

const bars = (n: number, step = 3600): Candle[] =>
  Array.from({ length: n }, (_, i) => {
    const c = 100 + Math.sin(i / 9) * 4 + i * 0.02;
    return { t: 1_800_000_000 + i * step, o: c - 0.3, h: c + 0.8, l: c - 0.9, c, v: 1000 + i };
  });

describe("chart card payload", () => {
  const candles = bars(400);
  const report = analyze({ asset: "SOL", timeframe: "1h", candles, now: new Date((candles.at(-1)!.t + 60) * 1000), callId: "t", learn: true });

  it("sends the last 300 bars with EMAs aligned bar-for-bar", () => {
    const p = chartPayload("SOL", "1h", candles, report);
    expect(p.candles).toHaveLength(300);
    expect(p.candles[0]!.t).toBe(candles[100]!.t);
    expect(p.ema20).toHaveLength(300);
    expect(p.ema50).toHaveLength(300);
    expect(p.ema20.every((x) => x === null || Number.isFinite(x))).toBe(true);
    expect(p.price).toBe(candles.at(-1)!.c);
    expect(p.market).toBeUndefined();
  });

  it("works out the 24h change from the bar a day earlier", () => {
    const p = chartPayload("SOL", "1h", candles, report);
    const dayAgo = candles.at(-25)!.c;
    expect(p.change24h).toBeCloseTo((candles.at(-1)!.c - dayAgo) / dayAgo, 10);
  });

  it("keeps at most two floors and two ceilings, and the market strike when given", () => {
    const m = { id: "m1", question: "Will SOL be above $100?", strike: 100, closesAt: "2027-01-01T00:00:00.000Z", yes: 0.4 };
    const p = chartPayload("SOL", "4h", candles, report, m);
    expect(p.supports.length).toBeLessThanOrEqual(2);
    expect(p.resistances.length).toBeLessThanOrEqual(2);
    expect(p.market).toEqual(m);
    expect(p.tradingView).toBe("https://www.tradingview.com/chart/?symbol=COINBASE%3ASOLUSD");
  });

  it("short history: sends what there is, with nulls before the EMA warms up", () => {
    const short = bars(80);
    const r = analyze({ asset: "BTC", timeframe: "1d", candles: short, now: new Date((short.at(-1)!.t + 60) * 1000), callId: "t", learn: true });
    const p = chartPayload("BTC", "1d", short, r);
    expect(p.candles).toHaveLength(80);
    expect(p.ema50[0]).toBeNull();
    expect(p.ema50.at(-1)).not.toBeNull();
  });
});
