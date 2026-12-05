import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ALL_STRINGS_FOR_LINT, FORBIDDEN_WORDS, banner, errorText, money, odds, payMessage, shares, utcShort } from "./index.js";

describe("copy", () => {
  it("contains no forbidden words in any source file", () => {
    const dir = new URL(".", import.meta.url).pathname;
    const files = readdirSync(dir).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));
    for (const f of files) {
      const text = readFileSync(join(dir, f), "utf8")
        .toLowerCase()
        // the forbidden list itself is allowed to name them
        .replace(/export const forbidden_words[\s\S]*?as const;/, "");
      for (const w of FORBIDDEN_WORDS) expect(text, `${f} contains "${w}"`).not.toContain(w);
    }
    for (const s of ALL_STRINGS_FOR_LINT()) for (const w of FORBIDDEN_WORDS) expect(s.toLowerCase()).not.toContain(w);
  });

  it("formats money per mode", () => {
    expect(money(5_000_000n, "real")).toBe("$5.00");
    expect(money(1_234_567_890n, "real")).toBe("$1,234.57");
    expect(money(5_000_000n, "learn")).toBe("5 demo dollars");
    expect(money(1_000_000n, "learn")).toBe("1 demo dollar");
    expect(money(2_500_000n, "learn")).toBe("2.50 demo dollars");
    expect(money(-3_000_000n, "real")).toBe("-$3.00");
  });

  it("formats odds and banners", () => {
    expect(odds(0.4)).toBe("about 40 out of 100 (40%)");
    expect(banner("learn")).toContain("Learn mode");
    expect(banner("real")).toContain("Real money");
  });

  it("fills error variables", () => {
    expect(errorText("LIMIT_HIT", { cap: "$20.00", left: "$5.00" })).toBe(
      "That's over your daily limit of $20.00. You have $5.00 left today.",
    );
  });

  it("formats UTC dates, shares and the wallet message", () => {
    const d = new Date("2026-12-02T16:00:00Z");
    expect(utcShort(d)).toBe("Wed 2 Dec, 16:00 UTC");
    expect(shares(7_659_999n)).toBe("7.65 shares");
    expect(payMessage({ side: "yes", amountIn: 5_000_000n, question: "SOL above $75?", closesAt: d, mode: "real" })).toBe(
      "Buy YES $5.00 · SOL above $75? · ends Wed 2 Dec, 16:00 UTC",
    );
  });
});
