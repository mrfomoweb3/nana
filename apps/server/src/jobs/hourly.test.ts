import { describe, expect, it } from "vitest";
import { hourlyId, hourlyStrike, nextHourlyClose } from "./hourly.js";
import { strikeUsd } from "./price-market.js";

describe("nextHourlyClose (next whole hour at least 30 min away)", () => {
  it("14:10 → 15:00", () => expect(nextHourlyClose(new Date("2026-12-06T14:10:00Z")).toISOString()).toBe("2026-12-06T15:00:00.000Z"));
  it("14:31 → 16:00 (15:00 is under 30 min away)", () => expect(nextHourlyClose(new Date("2026-12-06T14:31:00Z")).toISOString()).toBe("2026-12-06T16:00:00.000Z"));
  it("exactly 14:00 → 15:00", () => expect(nextHourlyClose(new Date("2026-12-06T14:00:00Z")).toISOString()).toBe("2026-12-06T15:00:00.000Z"));
  it("23:45 → 01:00 next day", () => expect(nextHourlyClose(new Date("2026-12-06T23:45:00Z")).toISOString()).toBe("2026-12-07T01:00:00.000Z"));
});

describe("hourly strikes and ids", () => {
  it("rounds to the coin's tick without float dust", () => {
    expect(hourlyStrike("SOL", 72.134)).toBe(72.1);
    expect(hourlyStrike("SOL", 72.16)).toBe(72.2);
    expect(hourlyStrike("ETH", 3021.6)).toBe(3022);
    expect(hourlyStrike("BTC", 89_354.9)).toBe(89_350);
  });
  it("formats strikes for people", () => {
    expect(strikeUsd(72.1)).toBe("$72.10");
    expect(strikeUsd(89_350)).toBe("$89,350");
  });
  it("one id per coin per close", () => {
    expect(hourlyId("SOL", new Date("2026-12-06T15:00:00Z"), "devnet")).toBe("sol-1h-20261206-1500-learn");
    expect(hourlyId("BTC", new Date("2026-12-07T01:00:00Z"), "mainnet")).toBe("btc-1h-20261207-0100");
  });
});
