import { describe, expect, it } from "vitest";
import { decide } from "./settle.js";

describe("settlement decision (\"above\" markets)", () => {
  it("YES only when strictly above the strike", () => {
    expect(decide(72.13, 72, ">")).toBe("yes");
    expect(decide(72, 72, ">")).toBe("no"); // exactly at the strike is NOT above
    expect(decide(71.99, 72, ">")).toBe("no");
  });
  it("supports >= when a market says so", () => expect(decide(72, 72, ">=")).toBe("yes"));
  it("defaults to strictly above", () => expect(decide(72, 72, null)).toBe("no"));
});
