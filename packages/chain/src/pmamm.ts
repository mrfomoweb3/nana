/**
 * pm-AMM wrapper (§2.1). Loads @pm-amm/sdk via its CJS build (Node ESM BN caveat).
 * - `ix.*` builders only: we add compute budget, ATAs and the Solana Pay reference ourselves.
 * - Prices are computed unit-free from reserves (pmamm-math.ts).
 * - Swap amounts come from a simulated transaction (exact, includes the 2% fee and accrual).
 */
import { createRequire } from "node:module";
import type * as Sdk from "@pm-amm/sdk";
import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  TransactionMessage,
  VersionedTransaction,
  type TransactionInstruction,
} from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { yesPriceFromReserves } from "./pmamm-math.js";

const require = createRequire(import.meta.url);
const sdk = require("@pm-amm/sdk") as typeof Sdk;
const sdkMath = require("@pm-amm/sdk/math") as { i80f48ToNumber: (raw: unknown) => number };

export const { CU, mapAnchorError, decodeName, solscanTxUrl, solscanAccountUrl, SWAP_FEE_BPS } = sdk;
export type SwapDirection = Sdk.SwapDirection;
export type Side = Sdk.Side;
export type MarketAccount = Sdk.MarketAccount;

/** Current Market account layout size (§2.1). */
export const MARKET_ACCOUNT_SIZE = 443;
export const MAX_ONCHAIN_NAME_BYTES = 64;

export type Network = "devnet" | "mainnet";

export function makeClient(conn: Connection, programId: string, usdcMint: string): Sdk.PmAmmClient {
  return sdk.PmAmmClient.readOnly(conn, new PublicKey(programId), new PublicKey(usdcMint));
}

type Anchor = { AnchorProvider: new (conn: Connection, wallet: unknown, opts: { commitment: "confirmed" }) => Sdk.PmAmmConfig["provider"] };
const anchor = require("@anchor-lang/core") as Anchor;

/** A client that signs with a server-held key (Nana's market authority). Enables `send.*`. */
export function makeSigningClient(conn: Connection, signer: Keypair, programId: string, usdcMint: string): Sdk.PmAmmClient {
  const wallet = {
    publicKey: signer.publicKey,
    payer: signer,
    async signTransaction<T extends Transaction | VersionedTransaction>(tx: T): Promise<T> {
      if (tx instanceof VersionedTransaction) tx.sign([signer]);
      else tx.partialSign(signer);
      return tx;
    },
    async signAllTransactions<T extends Transaction | VersionedTransaction>(txs: T[]): Promise<T[]> {
      for (const tx of txs) await wallet.signTransaction(tx);
      return txs;
    },
  };
  const provider = new anchor.AnchorProvider(conn, wallet, { commitment: "confirmed" });
  return sdk.PmAmmClient.fromProvider(provider as never, new PublicKey(programId), new PublicKey(usdcMint));
}

export function assertOnchainName(name: string): void {
  if (Buffer.byteLength(name, "utf8") > MAX_ONCHAIN_NAME_BYTES) throw new Error(`on-chain name over ${MAX_ONCHAIN_NAME_BYTES} bytes`);
}

/** u128 BN → number. Only ratios are used, so the fixed-point scale does not matter. */
const big = (v: { toString(): string }) => Number(BigInt(v.toString()));

export type MarketView = {
  pda: string;
  marketId: string;
  name: string;
  authority: string;
  startTs: number;
  endTs: number;
  resolved: boolean;
  winningSide: number;
  yesPrice: number;
  reserveYes: number;
  reserveNo: number;
  yesMint: string;
  noMint: string;
  collateralMint: string;
};

export function viewMarket(pda: PublicKey, m: MarketAccount): MarketView {
  const reserveYes = big(m.reserveYes);
  const reserveNo = big(m.reserveNo);
  const empty = reserveYes === 0 && reserveNo === 0;
  return {
    pda: pda.toBase58(),
    marketId: m.marketId.toString(),
    name: decodeName(m.name as number[]),
    authority: m.authority.toBase58(),
    startTs: Number(m.startTs.toString()),
    endTs: Number(m.endTs.toString()),
    resolved: m.resolved,
    winningSide: m.winningSide,
    yesPrice: empty ? m.initialPriceBps / 10_000 || 0.5 : yesPriceFromReserves(reserveYes, reserveNo),
    reserveYes,
    reserveNo,
    yesMint: m.yesMint.toBase58(),
    noMint: m.noMint.toBase58(),
    collateralMint: m.collateralMint.toBase58(),
  };
}

export { sdkMath };

export type BuildSwapArgs = {
  client: Sdk.PmAmmClient;
  conn: Connection;
  signer: PublicKey;
  market: PublicKey;
  marketAccount: MarketAccount;
  direction: SwapDirection;
  amountIn: bigint;
  minOutput: bigint;
  /** Solana Pay reference: read-only, non-signer key added to the swap instruction. */
  reference?: PublicKey;
  /** Who pays fees and token-account rent. Default: the signer. Learn mode: Nana's treasury. */
  payer?: PublicKey;
  /** Optional fee-payer keypair to partial-sign the built v0 transaction before serializing. */
  payerSigner?: Keypair;
};

/** Instructions for a user-signed swap: CU limit + idempotent ATAs + swap (+ reference). */
export async function buildSwapIxs(a: BuildSwapArgs): Promise<TransactionInstruction[]> {
  const usdcMint = a.marketAccount.collateralMint;
  const yesMint = a.marketAccount.yesMint;
  const noMint = a.marketAccount.noMint;
  const tokenProgram = await mintProgram(a.conn, yesMint);
  const usdcProgram = await mintProgram(a.conn, usdcMint);
  const ixs: TransactionInstruction[] = [ComputeBudgetProgram.setComputeUnitLimit({ units: CU.HEAVY })];
  for (const [mint, prog] of [
    [usdcMint, usdcProgram],
    [yesMint, tokenProgram],
    [noMint, tokenProgram],
  ] as const) {
    const ata = getAssociatedTokenAddressSync(mint, a.signer, false, prog);
    ixs.push(createAssociatedTokenAccountIdempotentInstruction(a.payer ?? a.signer, ata, a.signer, mint, prog));
  }
  const swap = await a.client.ix.swap({
    signer: a.signer,
    market: a.market,
    direction: a.direction,
    amountIn: a.amountIn,
    minOutput: a.minOutput,
    creatorAuthority: a.marketAccount.authority,
  });
  if (a.reference) swap.keys.push({ pubkey: a.reference, isSigner: false, isWritable: false });
  ixs.push(swap);
  return ixs;
}

const mintProgramCache = new Map<string, PublicKey>();
async function mintProgram(conn: Connection, mint: PublicKey): Promise<PublicKey> {
  const k = mint.toBase58();
  const hit = mintProgramCache.get(k);
  if (hit) return hit;
  const info = await conn.getAccountInfo(mint);
  if (!info) throw new Error(`mint not found ${k}`);
  mintProgramCache.set(k, info.owner);
  return info.owner;
}

export async function toVersionedTx(conn: Connection, payer: PublicKey, ixs: TransactionInstruction[]) {
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
  const msg = new TransactionMessage({ payerKey: payer, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message();
  return { tx: new VersionedTransaction(msg), blockhash, lastValidBlockHeight };
}

/** SPL token account: amount is u64 LE at byte offset 64 (same layout for Token and Token-2022 base). */
export function tokenAmountFromData(data: Buffer): bigint {
  if (data.length < 72) throw new Error("not a token account");
  return data.readBigUInt64LE(64);
}

export type SimQuote = { ok: true; output: bigint; unitsConsumed?: number } | { ok: false; error: string; errorName?: string; logs?: string[] };

/**
 * Exact quote: simulate the swap with minOutput = 0 from `signer` and read the output token balance.
 * `signer` must hold enough input tokens (sigVerify is off, so no key is needed).
 */
export async function simulateSwapQuote(a: Omit<BuildSwapArgs, "minOutput" | "reference">): Promise<SimQuote> {
  const outAta = await outputAta(a.conn, a.direction, a.marketAccount, a.signer);
  const pre = await a.conn.getAccountInfo(outAta);
  const preAmt = pre ? tokenAmountFromData(pre.data) : 0n;
  const ixs = await buildSwapIxs({ ...a, minOutput: 0n });
  const { tx } = await toVersionedTx(a.conn, a.payer ?? a.signer, ixs);
  const sim = await a.conn.simulateTransaction(tx, {
    sigVerify: false,
    replaceRecentBlockhash: true,
    commitment: "confirmed",
    accounts: { encoding: "base64", addresses: [outAta.toBase58()] },
  });
  if (sim.value.err) {
    const mapped = mapAnchorError({ logs: sim.value.logs, message: JSON.stringify(sim.value.err) });
    return { ok: false, error: JSON.stringify(sim.value.err), ...(mapped ? { errorName: mapped.name } : {}), ...(sim.value.logs ? { logs: sim.value.logs } : {}) };
  }
  const acct = sim.value.accounts?.[0];
  const b64 = acct?.data[0];
  if (!b64) return { ok: false, error: "no account in simulation" };
  const postAmt = tokenAmountFromData(Buffer.from(b64, "base64"));
  return { ok: true, output: postAmt - preAmt, ...(sim.value.unitsConsumed !== undefined ? { unitsConsumed: sim.value.unitsConsumed } : {}) };
}

/** The signer's token account that receives the swap output. */
export async function outputAta(conn: Connection, direction: SwapDirection, m: MarketAccount, signer: PublicKey): Promise<PublicKey> {
  const mint = outputMint(direction, m);
  return getAssociatedTokenAddressSync(mint, signer, false, await mintProgram(conn, mint));
}

export type BuiltSwap = {
  /** Unsigned, base64 — what the wallet signs. */
  base64: string;
  lastValidBlockHeight: number;
  /** Exact output from simulating this very transaction. */
  output: bigint;
};

/**
 * Build the user-signed swap and simulate it (§7.3, §13: every server-built tx is simulated).
 * The swap carries `minOutput`, so a price move past slippage fails the simulation with SlippageExceeded.
 */
export async function buildAndSimulateSwap(a: BuildSwapArgs): Promise<{ ok: true; built: BuiltSwap } | Extract<SimQuote, { ok: false }>> {
  const payer = a.payer ?? a.payerSigner?.publicKey ?? a.signer;
  const outAta = await outputAta(a.conn, a.direction, a.marketAccount, a.signer);
  const pre = await a.conn.getAccountInfo(outAta);
  const preAmt = pre ? tokenAmountFromData(pre.data) : 0n;
  const ixs = await buildSwapIxs({ ...a, payer });
  const { tx, lastValidBlockHeight } = await toVersionedTx(a.conn, payer, ixs);
  const sim = await a.conn.simulateTransaction(tx, {
    sigVerify: false,
    commitment: "confirmed",
    accounts: { encoding: "base64", addresses: [outAta.toBase58()] },
  });
  if (sim.value.err) {
    const mapped = mapAnchorError({ logs: sim.value.logs, message: JSON.stringify(sim.value.err) });
    return { ok: false, error: JSON.stringify(sim.value.err), ...(mapped ? { errorName: mapped.name } : {}), ...(sim.value.logs ? { logs: sim.value.logs } : {}) };
  }
  const b64 = sim.value.accounts?.[0]?.data[0];
  if (!b64) return { ok: false, error: "no account in simulation" };
  const output = tokenAmountFromData(Buffer.from(b64, "base64")) - preAmt;
  if (a.payerSigner) tx.sign([a.payerSigner]);
  return { ok: true, built: { base64: Buffer.from(tx.serialize()).toString("base64"), lastValidBlockHeight, output } };
}

export function outputMint(direction: SwapDirection, m: MarketAccount): PublicKey {
  switch (direction) {
    case "usdcToYes":
    case "noToYes":
      return m.yesMint;
    case "usdcToNo":
    case "yesToNo":
      return m.noMint;
    default:
      return m.collateralMint;
  }
}

export const buyDirection = (side: "yes" | "no"): SwapDirection => (side === "yes" ? "usdcToYes" : "usdcToNo");
export const sellDirection = (side: "yes" | "no"): SwapDirection => (side === "yes" ? "yesToUsdc" : "noToUsdc");
