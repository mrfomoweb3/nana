/** Money is bigint micro-units (6 dp) internally. Convert only at the edges. */
import { MICRO, SWAP_FEE_BPS } from "@nana/config";

const BPS = 10_000n;

/** Dollars (from user input, ≤ 6 dp) → micro. Rejects NaN/negative/too many decimals. */
export function usdToMicro(usd: number | string): bigint {
  const s = typeof usd === "number" ? usd.toFixed(6) : usd.trim();
  if (!/^\d+(\.\d{1,6})?$/.test(s)) throw new Error("invalid amount");
  const [whole, frac = ""] = s.split(".");
  return BigInt(whole!) * MICRO + BigInt(frac.padEnd(6, "0"));
}

export const microToUsd = (m: bigint): number => Number(m) / 1e6;

/** Fee on a USDC→YES/NO swap (2%, §2.1). Floors, like on-chain integer math. VERIFY rounding vs program. */
export const swapFee = (amountIn: bigint): bigint => (amountIn * BigInt(SWAP_FEE_BPS)) / BPS;
export const afterFee = (amountIn: bigint): bigint => amountIn - swapFee(amountIn);

/** Fee split: 50% protocol DAO / 50% market creator (Nana). */
export const creatorFee = (amountIn: bigint): bigint => swapFee(amountIn) / 2n;

/** Minimum acceptable output after slippage (bps). Rounded UP so the tolerance never exceeds slippageBps. */
export const applySlippage = (quotedOut: bigint, slippageBps: number): bigint => {
  const num = quotedOut * (BPS - BigInt(slippageBps));
  return (num + BPS - 1n) / BPS;
};
