import { Keypair, SystemProgram, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { describe, expect, it } from "vitest";
import { dailyTopUpAmount } from "../services/intents.js";
import { classifyChainStatus, extractSwapFill } from "./intents.js";

describe("BYO wallet top-up math", () => {
  const START = 1_000_000_000n; // 1,000 demo dollars

  it("skips top-up when wallet already holds at least the bet", () => {
    expect(dailyTopUpAmount(5_000_000n, 5_000_000n, START)).toBe(0n);
    expect(dailyTopUpAmount(50_000_000n, 5_000_000n, START)).toBe(0n);
  });

  it("tops up to LEARN_START_USDC when wallet holds less than the bet", () => {
    expect(dailyTopUpAmount(0n, 5_000_000n, START)).toBe(1_000_000_000n);
    expect(dailyTopUpAmount(2_000_000n, 5_000_000n, START)).toBe(998_000_000n);
  });

  it("covers a bet larger than start amount when needed", () => {
    expect(dailyTopUpAmount(1_000_000n, 2_000_000_000n, START)).toBe(1_999_000_000n);
  });
});

describe("keeper intent reconciliation", () => {
  it("classifies confirmed, finalized, errored, expired and in-flight txs", () => {
    expect(classifyChainStatus({ status: { err: null, confirmationStatus: "confirmed" }, blockHeight: null, builtValidHeight: 100, ageMs: 5_000 })).toEqual({ state: "filled" });
    expect(classifyChainStatus({ status: { err: null, confirmationStatus: "finalized" }, blockHeight: null, builtValidHeight: 100, ageMs: 5_000 })).toEqual({ state: "filled" });
    expect(classifyChainStatus({ status: { err: null, confirmationStatus: "processed" }, blockHeight: null, builtValidHeight: 100, ageMs: 5_000 })).toEqual({ state: "waiting" });
    expect(classifyChainStatus({ status: { err: { InstructionError: [0, { Custom: 6001 }] }, confirmationStatus: "confirmed" }, blockHeight: null, builtValidHeight: 100, ageMs: 5_000 })).toEqual({
      state: "failed",
      error: "{\"InstructionError\":[0,{\"Custom\":6001}]}",
    });
    expect(classifyChainStatus({ status: null, blockHeight: 101, builtValidHeight: 100, ageMs: 10_000 })).toEqual({ state: "failed", error: "TX_EXPIRED" });
    expect(classifyChainStatus({ status: null, blockHeight: 99, builtValidHeight: 100, ageMs: 10_000 })).toEqual({ state: "waiting" });
    expect(classifyChainStatus({ status: null, blockHeight: null, builtValidHeight: null, ageMs: 6 * 60_000 })).toEqual({ state: "failed", error: "TX_NOT_FOUND" });
  });

  it("extracts exact swap fill amounts from pre/post token balances", () => {
    const buyer = "BuyerPubkey11111111111111111111111111111111";
    const yesMint = "YesMint111111111111111111111111111111111111";
    const usdcMint = "UsdcMint11111111111111111111111111111111111";

    const fill = extractSwapFill({
      buyerPubkey: buyer,
      outMint: yesMint,
      usdcMint,
      preTokenBalances: [
        { accountIndex: 1, mint: usdcMint, owner: buyer, uiTokenAmount: { amount: "1000000000", decimals: 6, uiAmount: 1000, uiAmountString: "1000" } },
        { accountIndex: 2, mint: yesMint, owner: buyer, uiTokenAmount: { amount: "1000000", decimals: 6, uiAmount: 1, uiAmountString: "1" } },
      ],
      postTokenBalances: [
        { accountIndex: 1, mint: usdcMint, owner: buyer, uiTokenAmount: { amount: "995000000", decimals: 6, uiAmount: 995, uiAmountString: "995" } },
        { accountIndex: 2, mint: yesMint, owner: buyer, uiTokenAmount: { amount: "10723954", decimals: 6, uiAmount: 10.723954, uiAmountString: "10.723954" } },
      ],
      fallbackAmountIn: 5_000_000n,
      fallbackSharesOut: 9_500_000n,
      fallbackPrice: 0.52,
    });

    expect(fill.usdcIn).toBe(5_000_000n);
    expect(fill.sharesOut).toBe(9_723_954n);
    expect(fill.fee).toBe(100_000n);
    expect(Number(fill.price)).toBeCloseTo(5_000_000 / 9_723_954, 6);
  });

  it("falls back cleanly to intent amounts when token balances are absent", () => {
    const fill = extractSwapFill({
      buyerPubkey: null,
      outMint: null,
      usdcMint: "UsdcMint",
      fallbackAmountIn: 5_000_000n,
      fallbackSharesOut: 9_000_000n,
      fallbackPrice: 0.555,
    });
    expect(fill.usdcIn).toBe(5_000_000n);
    expect(fill.sharesOut).toBe(9_000_000n);
    expect(fill.fee).toBe(100_000n);
  });

  it("partial-signs v0 tx with treasury fee payer while leaving user signature slot empty", () => {
    const treasury = Keypair.generate();
    const user = Keypair.generate();
    const ix = SystemProgram.transfer({ fromPubkey: user.publicKey, toPubkey: treasury.publicKey, lamports: 1 });
    const msg = new TransactionMessage({
      payerKey: treasury.publicKey,
      recentBlockhash: "11111111111111111111111111111111",
      instructions: [ix],
    }).compileToV0Message();
    const tx = new VersionedTransaction(msg);
    tx.sign([treasury]);

    const roundTripped = VersionedTransaction.deserialize(Buffer.from(Buffer.from(tx.serialize()).toString("base64"), "base64"));
    expect(roundTripped.signatures).toHaveLength(2);
    expect(roundTripped.signatures[0]!.some((b) => b !== 0)).toBe(true); // treasury fee payer signed
    expect(roundTripped.signatures[1]!.every((b) => b === 0)).toBe(true); // user slot empty for Phantom
  });
});
