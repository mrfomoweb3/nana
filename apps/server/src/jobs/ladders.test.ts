import { describe, expect, it } from "vitest";
import { nextClose } from "./ladders.js";

describe("nextClose (daily ladders close at 16:00 UTC, at least 12 h away)", () => {
  it("same day when it is early", () => expect(nextClose(new Date("2026-12-02T03:00:00Z")).toISOString()).toBe("2026-12-02T16:00:00.000Z"));
  it("next day when today's close is under 12 h away", () => expect(nextClose(new Date("2026-12-02T10:00:00Z")).toISOString()).toBe("2026-12-03T16:00:00.000Z"));
  it("next day right after creation time (16:05)", () => expect(nextClose(new Date("2026-12-02T16:05:00Z")).toISOString()).toBe("2026-12-03T16:00:00.000Z"));
});
