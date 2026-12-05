import { ATR, BollingerBands, EMA, MACD, RSI, SMA } from "technicalindicators";
import { describe, expect, it } from "vitest";
import { makeCandles } from "./__fixtures__/candles.js";
import { atr, bollinger, ema, macd, pivots, realisedVol, rsi, sma, supportResistance } from "./indicators.js";

const candles = makeCandles();
const closes = candles.map((c) => c.c);
const tail = <T>(a: T[], n: number) => a.slice(a.length - n);
const close = (a: number[], b: number[], tol: number) => {
  expect(a.length).toBe(b.length);
  a.forEach((x, i) => expect(Math.abs(x - b[i]!), `i=${i} ${x} vs ${b[i]}`).toBeLessThan(tol));
};

describe("indicators vs technicalindicators oracle", () => {
  it("sma", () => {
    const o = SMA.calculate({ period: 20, values: closes });
    close(tail(sma(closes, 20), o.length), o, 1e-6);
  });
  it("ema", () => {
    for (const n of [20, 50]) {
      const o = EMA.calculate({ period: n, values: closes });
      close(tail(ema(closes, n), o.length), o, 1e-6);
    }
  });
  it("rsi", () => {
    const o = RSI.calculate({ period: 14, values: closes });
    const ours = tail(rsi(closes, 14), o.length);
    // oracle rounds RSI to 2 decimals; compare at that precision
    close(ours.map((x) => Math.round(x * 100) / 100), o, 1e-6);
  });
  it("atr", () => {
    const o = ATR.calculate({ period: 14, high: candles.map((c) => c.h), low: candles.map((c) => c.l), close: closes });
    close(tail(atr(candles, 14), o.length), o, 1e-6);
  });
  it("bollinger", () => {
    const o = BollingerBands.calculate({ period: 20, stdDev: 2, values: closes });
    const ours = tail(bollinger(closes, 20, 2), o.length);
    close(ours.map((b) => b!.upper), o.map((b) => b.upper), 1e-6);
    close(ours.map((b) => b!.lower), o.map((b) => b.lower), 1e-6);
  });
  it("macd", () => {
    const o = MACD.calculate({ values: closes, fastPeriod: 12, slowPeriod: 26, signalPeriod: 9, SimpleMAOscillator: false, SimpleMASignal: false });
    const withSig = o.filter((x) => x.signal !== undefined);
    const ours = tail(macd(closes), withSig.length);
    close(ours.map((m) => m!.line), withSig.map((m) => m.MACD!), 1e-6);
    close(ours.map((m) => m!.signal), withSig.map((m) => m.signal!), 1e-6);
  });
});

describe("other indicators", () => {
  it("realised vol is positive and sane for ~1% hourly moves", () => {
    const v = realisedVol(closes, 24 * 365);
    expect(v).toBeGreaterThan(0.2);
    expect(v).toBeLessThan(1.5);
  });
  it("pivots find a planted swing high and low", () => {
    const c = [5, 6, 7, 10, 7, 6, 5, 4, 3, 1, 3, 4, 5].map((x, i) => ({ t: i, o: x, h: x, l: x, c: x, v: 0 }));
    const p = pivots(c);
    expect(p).toContainEqual({ index: 3, price: 10, kind: "high" });
    expect(p).toContainEqual({ index: 9, price: 1, kind: "low" });
  });
  it("support below and resistance above price", () => {
    const a = atr(candles).at(-1)!;
    const price = closes.at(-1)!;
    const { supports, resistances } = supportResistance(candles, price, a);
    supports.forEach((s) => expect(s).toBeLessThan(price));
    resistances.forEach((r) => expect(r).toBeGreaterThan(price));
    expect(supports.length + resistances.length).toBeGreaterThan(0);
  });
});
