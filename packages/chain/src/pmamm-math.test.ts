import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { capitalPhi, decayFactor, lEffFromReserves, phi, solveU, yesPriceFromReserves } from "./pmamm-math.js";

const require = createRequire(import.meta.url);
const sdkMath = require("@pm-amm/sdk/math") as {
  priceFromReserves: (x: number, y: number, l: number) => number;
  capitalPhi: (z: number) => number;
};

/** Reserves for a given u and L from the invariant. */
const reserves = (u: number, L: number) => {
  const y = L * (u * capitalPhi(u) + phi(u));
  return { x: y - u * L, y };
};

describe("unit-free pm-AMM price", () => {
  it("recovers u and L from reserves at any scale", () => {
    for (const u of [-2.5, -1, -0.2, 0, 0.3, 1.1, 2.4]) {
      for (const L of [1, 1234.5, 2 ** 64 * 50]) {
        const { x, y } = reserves(u, L);
        expect(solveU(x, y)).toBeCloseTo(u, 6);
        expect(lEffFromReserves(x, y) / L).toBeCloseTo(1, 6);
      }
    }
  });
  it("agrees with the SDK's priceFromReserves", () => {
    for (const u of [-1.5, -0.4, 0, 0.7, 1.9]) {
      const L = 4321;
      const { x, y } = reserves(u, L);
      expect(yesPriceFromReserves(x, y)).toBeCloseTo(sdkMath.priceFromReserves(x, y, L), 6);
    }
  });
  it("our Φ matches the SDK's Φ", () => {
    for (const z of [-3, -1, 0, 0.5, 2]) expect(capitalPhi(z)).toBeCloseTo(sdkMath.capitalPhi(z), 6);
  });
  it("50/50 pool prices at 0.5", () => {
    expect(yesPriceFromReserves(1000, 1000)).toBeCloseTo(0.5, 7); // erfc approx error < 1.2e-7
  });
  it("decay factor is unit-free", () => {
    expect(decayFactor(100, 0, 75)).toBeCloseTo(0.5, 12);
    expect(decayFactor(100_000, 0, 75_000)).toBeCloseTo(0.5, 12);
    expect(decayFactor(100, 0, 100)).toBe(0);
  });
});
