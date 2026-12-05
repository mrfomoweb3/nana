import { describe, expect, it } from "vitest";
import { MICRO } from "@nana/config";
import { afterFee, applySlippage, creatorFee, swapFee, usdToMicro } from "./money.js";
import { checkLeverage, checkSpend, effectiveCap, requestCapChange, scheduleCapRaise, utcDay } from "./limits.js";
import { canTransition, idemKey, isExpired, payable, transition, IntentTransitionError } from "./intents.js";
import { CHILD_TOOLS, resolveMode, sanitizeNickname, visibleTools } from "./modes.js";

const usd = (n: number) => BigInt(Math.round(n * 1e6));

describe("money + fee math (§18.1)", () => {
  it("buy $10 → curve gets $9.80", () => {
    expect(swapFee(10n * MICRO)).toBe(200_000n);
    expect(afterFee(10n * MICRO)).toBe(9_800_000n);
    expect(creatorFee(10n * MICRO)).toBe(100_000n);
  });
  it("minOutput within slippage", () => {
    const q = 12_345_678n;
    const m = applySlippage(q, 150);
    expect(m).toBe((q * 9850n + 9999n) / 10000n);
    expect(m).toBeLessThan(q);
    expect(Number(q - m) / Number(q)).toBeLessThanOrEqual(0.015);
  });
  it("parses dollars safely", () => {
    expect(usdToMicro("5")).toBe(5_000_000n);
    expect(usdToMicro("0.000001")).toBe(1n);
    expect(usdToMicro(2.5)).toBe(2_500_000n);
    expect(() => usdToMicro("-1")).toThrow();
    expect(() => usdToMicro("1.0000001")).toThrow();
    expect(() => usdToMicro(Number.NaN)).toThrow();
  });
});

describe("limits (§4.3)", () => {
  const base = { spentToday: 0n, dailyCap: usd(20), openPositions: 0, pendingIntents: 0 };
  it("learn caps", () => {
    expect(checkSpend({ ...base, mode: "learn", kind: "prediction", amount: usd(100) }).ok).toBe(true);
    expect(checkSpend({ ...base, mode: "learn", kind: "prediction", amount: usd(101) })).toMatchObject({ ok: false, code: "PER_TRADE_LIMIT" });
    expect(checkSpend({ ...base, mode: "learn", kind: "prediction", amount: usd(50), spentToday: usd(460) })).toMatchObject({ ok: false, code: "LIMIT_HIT" });
    expect(checkSpend({ ...base, mode: "learn", kind: "prediction", amount: usd(1), openPositions: 20 })).toMatchObject({ ok: false, code: "TOO_MANY_POSITIONS" });
  });
  it("real caps", () => {
    expect(checkSpend({ ...base, mode: "real", kind: "prediction", amount: usd(0.5) })).toMatchObject({ code: "BELOW_MIN" });
    expect(checkSpend({ ...base, mode: "real", kind: "prediction", amount: usd(10) }).ok).toBe(true);
    expect(checkSpend({ ...base, mode: "real", kind: "prediction", amount: usd(11) })).toMatchObject({ code: "PER_TRADE_LIMIT" });
    expect(checkSpend({ ...base, mode: "real", kind: "prediction", amount: usd(50), perTradeCap: usd(100), dailyCap: usd(500) }).ok).toBe(true);
    expect(checkSpend({ ...base, mode: "real", kind: "prediction", amount: usd(150), perTradeCap: usd(999), dailyCap: usd(500) })).toMatchObject({ code: "PER_TRADE_LIMIT" });
    expect(checkSpend({ ...base, mode: "real", kind: "prediction", amount: usd(5), spentToday: usd(16) })).toMatchObject({ code: "LIMIT_HIT" });
    expect(checkSpend({ ...base, mode: "real", kind: "prediction", amount: usd(5), pendingIntents: 3 })).toMatchObject({ code: "TOO_MANY_PENDING" });
    expect(checkSpend({ ...base, mode: "real", kind: "perp", amount: usd(9) })).toMatchObject({ code: "BELOW_MIN" });
    expect(checkSpend({ ...base, mode: "real", kind: "perp", amount: usd(10) }).ok).toBe(true);
  });
  it("daily cap rolls over at 00:00 UTC", () => {
    expect(utcDay(new Date("2026-12-02T23:59:59.999Z"))).toBe("2026-12-02");
    expect(utcDay(new Date("2026-12-03T00:00:00.000Z"))).toBe("2026-12-03");
  });
  it("raise-cap rejected via tool; lower applies", () => {
    expect(requestCapChange(usd(20), usd(10))).toEqual({ applied: true, cap: usd(10) });
    expect(requestCapChange(usd(20), usd(30))).toEqual({ applied: false, code: "RAISE_LIMIT_VIA_WEB" });
  });
  it("web raise waits 24h and is capped at $500", () => {
    const now = new Date("2026-12-02T10:00:00Z");
    const s = scheduleCapRaise(usd(1000), now);
    expect(s.pendingCap).toBe(usd(500));
    expect(effectiveCap(usd(20), s.pendingCap, s.effectiveAt, new Date("2026-12-03T09:59:59Z"))).toBe(usd(20));
    expect(effectiveCap(usd(20), s.pendingCap, s.effectiveAt, new Date("2026-12-03T10:00:00Z"))).toBe(usd(500));
  });
  it("leverage 1.1–2x", () => {
    expect(checkLeverage(1.1)).toBe(true);
    expect(checkLeverage(2)).toBe(true);
    expect(checkLeverage(1.09)).toBe(false);
    expect(checkLeverage(2.01)).toBe(false);
  });
});

describe("intents (§7.6)", () => {
  it("valid transitions", () => {
    expect(transition("pending", "approved")).toBe("approved");
    expect(transition("approved", "filled")).toBe("filled");
    expect(canTransition("pending", "filled")).toBe(false);
    expect(canTransition("filled", "pending")).toBe(false);
    expect(() => transition("expired", "approved")).toThrow(IntentTransitionError);
  });
  it("single use + expiry", () => {
    const now = new Date("2026-12-02T10:00:00Z");
    const exp = new Date(now.getTime() + 600_000);
    expect(payable("pending", exp, now)).toEqual({ ok: true });
    expect(payable("approved", exp, now)).toMatchObject({ ok: false, http: 409 });
    expect(payable("pending", exp, exp)).toMatchObject({ ok: false, http: 410 });
    expect(isExpired("pending", exp, exp)).toBe(true);
    expect(isExpired("filled", exp, exp)).toBe(false);
  });
  it("idempotency key is stable within a minute and key-order independent", () => {
    const t = new Date("2026-12-02T10:00:05Z");
    const a = idemKey("u1", { side: "yes", amount: 5n, market: "m" }, t);
    const b = idemKey("u1", { market: "m", amount: 5n, side: "yes" }, new Date("2026-12-02T10:00:55Z"));
    expect(a).toBe(b);
    expect(idemKey("u1", { side: "yes", amount: 5n, market: "m" }, new Date("2026-12-02T10:01:00Z"))).not.toBe(a);
    expect(idemKey("u2", { side: "yes", amount: 5n, market: "m" }, t)).not.toBe(a);
  });
});

describe("modes (§4, §8)", () => {
  const flags = { FEATURE_GLOAM: false, FEATURE_REAL_MODE: true };
  const opts = { geoBlocked: ["US"], realEnabled: true, now: new Date("2026-12-02T00:00:00Z") };
  it("child cannot get real tools", () => {
    const t = visibleTools("learner_child", flags);
    expect(t).toEqual([...CHILD_TOOLS]);
    for (const x of ["claim_winnings", "set_limits", "real_mode_setup", "cancel_intent", "private_send", "private_balance"]) expect(t).not.toContain(x);
  });
  it("gloam tools only when flagged, adults only", () => {
    expect(visibleTools("adult", flags)).not.toContain("private_send");
    expect(visibleTools("adult", { ...flags, FEATURE_GLOAM: true })).toContain("private_send");
    expect(visibleTools("guest", { ...flags, FEATURE_GLOAM: true })).not.toContain("private_send");
  });
  it("mode resolution", () => {
    const child = { type: "learner_child" as const, realGateAt: new Date(), country: "GB", selfExcludedUntil: null };
    expect(resolveMode(child, "real", opts)).toMatchObject({ ok: false, code: "CHILD_REAL", mode: "learn" });
    const adult = { type: "adult" as const, realGateAt: null, country: "GB", selfExcludedUntil: null };
    expect(resolveMode(adult, undefined, opts)).toEqual({ mode: "learn", ok: true });
    expect(resolveMode(adult, "real", opts)).toMatchObject({ code: "REAL_GATE" });
    const gated = { ...adult, realGateAt: new Date() };
    expect(resolveMode(gated, "real", opts)).toEqual({ mode: "real", ok: true });
    expect(resolveMode({ ...gated, country: "us" }, "real", opts)).toMatchObject({ code: "GEO_BLOCKED" });
    expect(resolveMode({ ...gated, selfExcludedUntil: new Date("2026-12-09T00:00:00Z") }, "real", opts)).toMatchObject({ code: "SELF_EXCLUDED" });
  });
  it("nickname sanitiser", () => {
    expect(sanitizeNickname("  Grandma 🌻  ")).toBe("Grandma 🌻");
    expect(sanitizeNickname("<script>alert(1)</script>")).toBe("scriptalert1script");
    expect(sanitizeNickname("http://evil.example")).toBe("httpevilexample");
    expect(sanitizeNickname("a".repeat(40))).toHaveLength(20);
    expect(sanitizeNickname("!!!")).toBeNull();
  });
});

describe("prediction intent payloads", () => {
  it("round-trips params and quote", async () => {
    const m = await import("./intents.js");
    const p = { marketId: "sol-75-d1", side: "yes" as const, amountIn: 5_000_000n };
    expect(m.parsePredictionParams(JSON.parse(JSON.stringify(m.encodePredictionParams(p))))).toEqual(p);
    const q = { fee: 100_000n, expectedOut: 7_650_000n, avgPrice: 0.64, poolPrice: 0.62 };
    expect(m.parsePredictionQuote(JSON.parse(JSON.stringify(m.encodePredictionQuote(q))))).toEqual(q);
  });
  it("rejects bad payloads", async () => {
    const m = await import("./intents.js");
    expect(m.parsePredictionParams({ marketId: "x", side: "maybe", amountIn: "1" })).toBeNull();
    expect(m.parsePredictionParams({ marketId: "x", side: "yes", amountIn: "-1" })).toBeNull();
    expect(m.parsePredictionParams({ marketId: "x", side: "yes", amountIn: 5 })).toBeNull();
    expect(m.parsePredictionQuote({ fee: "1", expectedOut: "2", avgPrice: 1.2, poolPrice: 0.5 })).toBeNull();
    expect(m.parsePredictionQuote(null)).toBeNull();
  });
});
