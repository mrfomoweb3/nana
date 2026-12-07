/**
 * Learn mode on devnet (§7.1): every user gets a demo wallet derived from DEMO_WALLET_MASTER_SEED,
 * funded with LEARN_START_USDC of Nana's demo dollars. Trades are real pm-AMM swaps on devnet, signed by
 * the server with the user's demo key; Nana's treasury pays fees and token-account rent.
 * Shared by the MCP tools and the web dashboard so both show the same numbers.
 *
 * trades rows: buys store usdcIn > 0, sharesOut > 0; sells store usdcIn < 0 (received) and sharesOut < 0 (sold).
 */
import { ComputeBudgetProgram, Keypair, PublicKey, sendAndConfirmRawTransaction } from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction, createTransferInstruction, getAssociatedTokenAddressSync, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { LIMITS } from "@nana/config";
import { CU, buildSwapIxs, buyDirection, demoKeypair, keypairFromEnv, outputAta, sellDirection, simulateSwapQuote, toVersionedTx, tokenAmountFromData, type MarketAccount } from "@nana/chain";
import { applySlippage, checkSpend, swapFee, utcDay } from "@nana/core";
import { and, desc, eq, gte, inArray, learnTopups, lte, markets, sql, trades, wallets } from "@nana/db";
import { codeFromPmAmmError, type ErrorCode } from "@nana/copy";
import type { Deps } from "../deps.js";
import { fetchLive } from "./markets.js";

const MICRO = 1_000_000n;
export class LearnError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly vars: Record<string, string | number | bigint> = {},
  ) {
    super(code);
  }
}

function treasury(d: Deps): Keypair {
  if (!d.env.LEARN_TREASURY_KEY) throw new LearnError("INTERNAL");
  return keypairFromEnv(d.env.LEARN_TREASURY_KEY);
}
function seed(d: Deps): string {
  if (!d.env.DEMO_WALLET_MASTER_SEED) throw new LearnError("INTERNAL");
  return d.env.DEMO_WALLET_MASTER_SEED;
}
const demoMint = (d: Deps) => new PublicKey(d.usdcMint.devnet);
const ata = (mint: PublicKey, owner: PublicKey, prog = TOKEN_PROGRAM_ID) => getAssociatedTokenAddressSync(mint, owner, false, prog);

async function tokenBalance(d: Deps, account: PublicKey): Promise<bigint> {
  const info = await d.conn.devnet.getAccountInfo(account, "confirmed");
  return info ? tokenAmountFromData(info.data) : 0n;
}

/** The user's demo wallet; created and funded with the starting demo dollars on first use. */
export async function demoWallet(d: Deps, userId: string): Promise<{ keypair: Keypair; index: number; created: boolean }> {
  const [row] = await d.db
    .select()
    .from(wallets)
    .where(and(eq(wallets.userId, userId), eq(wallets.network, "devnet"), eq(wallets.kind, "demo")))
    .limit(1);
  if (row && row.derivationIndex !== null) return { keypair: demoKeypair(seed(d), row.derivationIndex), index: row.derivationIndex, created: false };

  // Next free derivation index (unique index guards races; retry once on conflict).
  for (let attempt = 0; attempt < 3; attempt++) {
    const [{ next }] = (await d.db.execute(sql`select coalesce(max(derivation_index), -1) + 1 as next from wallets`)) as unknown as [{ next: number }];
    const index = Number(next);
    const kp = demoKeypair(seed(d), index);
    const inserted = await d.db
      .insert(wallets)
      .values({ userId, network: "devnet", kind: "demo", pubkey: kp.publicKey.toBase58(), derivationIndex: index })
      .onConflictDoNothing()
      .returning({ id: wallets.id });
    if (inserted.length) {
      // Funding failure must not lock the person out: the wallet exists and "Top up" retries.
      await fundDemoWallet(d, userId, kp.publicKey, BigInt(d.env.LEARN_START_USDC) * MICRO).catch((err: unknown) =>
        d.log.error({ err: String(err).slice(0, 200) }, "demo wallet funding failed"),
      );
      return { keypair: kp, index, created: true };
    }
  }
  throw new LearnError("INTERNAL");
}

/** Treasury → any devnet wallet demo dollars (treasury pays ATA rent and tx fee). */
export async function sendDemoDollars(d: Deps, owner: PublicKey, amount: bigint): Promise<string> {
  const t = treasury(d);
  const mint = demoMint(d);
  const ixs = [
    createAssociatedTokenAccountIdempotentInstruction(t.publicKey, ata(mint, owner), owner, mint),
    createTransferInstruction(ata(mint, t.publicKey), ata(mint, owner), t.publicKey, amount),
  ];
  const { tx } = await toVersionedTx(d.conn.devnet, t.publicKey, ixs);
  tx.sign([t]);
  return sendAndConfirmRawTransaction(d.conn.devnet, Buffer.from(tx.serialize()), { commitment: "confirmed" });
}

/** Treasury → user demo dollars (treasury pays rent and fees). Recorded once per UTC day in learn_topups. */
async function fundDemoWallet(d: Deps, userId: string, owner: PublicKey, amount: bigint): Promise<string> {
  const sig = await sendDemoDollars(d, owner, amount);
  await d.db.insert(learnTopups).values({ userId, day: utcDay(d.now()), amount, txSig: sig }).onConflictDoNothing();
  return sig;
}

/** All devnet wallets belonging to a user: practice wallet (`demo`) plus any linked BYO wallet (`linked`). */
export async function devnetWalletPubkeys(d: Deps, userId: string): Promise<PublicKey[]> {
  const rows = await d.db
    .select({ pubkey: wallets.pubkey })
    .from(wallets)
    .where(and(eq(wallets.userId, userId), eq(wallets.network, "devnet")));
  const seen = new Set<string>();
  const out: PublicKey[] = [];
  for (const r of rows) {
    if (seen.has(r.pubkey)) continue;
    seen.add(r.pubkey);
    out.push(new PublicKey(r.pubkey));
  }
  return out;
}

/** The user's linked BYO devnet wallet, if they have approved a trade with one. */
export async function linkedDevnetWallet(d: Deps, userId: string): Promise<PublicKey | null> {
  const [row] = await d.db
    .select({ pubkey: wallets.pubkey })
    .from(wallets)
    .where(and(eq(wallets.userId, userId), eq(wallets.network, "devnet"), eq(wallets.kind, "linked")))
    .limit(1);
  return row ? new PublicKey(row.pubkey) : null;
}

export async function demoBalance(d: Deps, owner: PublicKey): Promise<bigint> {
  return tokenBalance(d, ata(demoMint(d), owner));
}

/** One free top-up back to the starting amount per UTC day (get_learn_money). */
export async function topUp(d: Deps, userId: string): Promise<{ added: bigint; sig: string | null }> {
  const { keypair } = await demoWallet(d, userId);
  const start = BigInt(d.env.LEARN_START_USDC) * MICRO;
  const have = await demoBalance(d, keypair.publicKey);
  if (have >= start) return { added: 0n, sig: null };
  const [done] = await d.db.select().from(learnTopups).where(and(eq(learnTopups.userId, userId), eq(learnTopups.day, utcDay(d.now())))).limit(1);
  if (done) throw new LearnError("LIMIT_HIT", { cap: "one top-up", left: "0" });
  const sig = await fundDemoWallet(d, userId, keypair.publicKey, start - have);
  return { added: start - have, sig };
}

async function learnMarket(d: Deps, marketId: string) {
  const [m] = await d.db.select().from(markets).where(eq(markets.id, marketId)).limit(1);
  if (!m || m.network !== "devnet") throw new LearnError("NOT_FOUND");
  if (m.status !== "open" || d.now().getTime() >= m.closesAt.getTime() - LIMITS.tradeCutoffMs) throw new LearnError("MARKET_EXPIRED");
  const account = (await d.pm.devnet.program.account.market.fetch(new PublicKey(m.marketPda))) as MarketAccount;
  return { m, account };
}

export async function spentToday(d: Deps, userId: string): Promise<bigint> {
  const start = new Date(`${utcDay(d.now())}T00:00:00Z`);
  const [r] = await d.db
    .select({ s: sql<string>`coalesce(sum(case when ${trades.usdcIn} > 0 then ${trades.usdcIn} else 0 end), 0)` })
    .from(trades)
    .where(and(eq(trades.userId, userId), eq(trades.mode, "learn"), gte(trades.createdAt, start)));
  return BigInt(r?.s ?? "0");
}

export type LearnQuote = { marketId: string; question: string; side: "yes" | "no"; amountIn: bigint; fee: bigint; sharesOut: bigint; avgPrice: number };

/** Exact quote: simulate the swap from the user's demo wallet. */
export async function quoteLearnBuy(d: Deps, userId: string, marketId: string, side: "yes" | "no", amountIn: bigint): Promise<LearnQuote> {
  const { m, account } = await learnMarket(d, marketId);
  const { keypair } = await demoWallet(d, userId);
  const have = await demoBalance(d, keypair.publicKey);
  if (have < amountIn) throw new LearnError("INSUFFICIENT_BALANCE", { unit: "demo dollars", have: (Number(have) / 1e6).toFixed(2) });
  const q = await simulateSwapQuote({ client: d.pm.devnet, conn: d.conn.devnet, signer: keypair.publicKey, payer: treasury(d).publicKey, market: new PublicKey(m.marketPda), marketAccount: account, direction: buyDirection(side), amountIn });
  if (!q.ok) {
    d.log.warn({ err: q.error, name: q.errorName }, "learn quote simulation failed");
    throw new LearnError(q.errorName ? codeFromPmAmmError(q.errorName) : "INTERNAL");
  }
  return { marketId, question: m.question, side, amountIn, fee: swapFee(amountIn), sharesOut: q.output, avgPrice: Number(amountIn) / Number(q.output) };
}

export type LearnReceipt = LearnQuote & { sig: string; balanceAfter: bigint };

export async function placeLearnBuy(d: Deps, userId: string, marketId: string, side: "yes" | "no", amountIn: bigint, intentId?: string): Promise<LearnReceipt> {
  const open = await openPositionCount(d, userId);
  const check = checkSpend({ mode: "learn", kind: "prediction", amount: amountIn, spentToday: await spentToday(d, userId), openPositions: open, pendingIntents: 0, dailyCap: LIMITS.learn.daily });
  if (!check.ok) throw new LearnError(check.code, check.vars);

  const quote = await quoteLearnBuy(d, userId, marketId, side, amountIn);
  const { m, account } = await learnMarket(d, marketId);
  const { keypair } = await demoWallet(d, userId);
  const t = treasury(d);
  const market = new PublicKey(m.marketPda);
  const outAta = await outputAta(d.conn.devnet, buyDirection(side), account, keypair.publicKey);
  const before = await tokenBalance(d, outAta);
  const ixs = await buildSwapIxs({ client: d.pm.devnet, conn: d.conn.devnet, signer: keypair.publicKey, payer: t.publicKey, market, marketAccount: account, direction: buyDirection(side), amountIn, minOutput: applySlippage(quote.sharesOut, d.env.LEARN_SLIPPAGE_BPS) });
  const { tx } = await toVersionedTx(d.conn.devnet, t.publicKey, ixs);
  tx.sign([t, keypair]);
  let sig: string;
  try {
    sig = await sendAndConfirmRawTransaction(d.conn.devnet, Buffer.from(tx.serialize()), { commitment: "confirmed" });
  } catch (err) {
    d.log.warn({ err: String(err).slice(0, 300) }, "learn buy failed");
    throw new LearnError(/SlippageExceeded|0x1771/.test(String(err)) ? "PRICE_MOVED" : "RPC_BUSY");
  }
  const got = (await tokenBalance(d, outAta)) - before;
  await d.db.insert(trades).values({ userId, mode: "learn", marketId, side, intentId: intentId ?? null, usdcIn: amountIn, sharesOut: got, fee: quote.fee, price: String(Number(amountIn) / Number(got)), txSig: sig });
  return { ...quote, sharesOut: got, avgPrice: Number(amountIn) / Number(got), sig, balanceAfter: await demoBalance(d, keypair.publicKey) };
}

/** Sell shares back to the pool for demo dollars. */
export async function placeLearnSell(d: Deps, userId: string, marketId: string, side: "yes" | "no", sharesArg: bigint | "all"): Promise<LearnReceipt> {
  const { m, account } = await learnMarket(d, marketId);
  const { keypair } = await demoWallet(d, userId);
  const t = treasury(d);
  const market = new PublicKey(m.marketPda);
  const sideMint = side === "yes" ? account.yesMint : account.noMint;
  const sideAta = await outputAta(d.conn.devnet, buyDirection(side), account, keypair.publicKey);
  const held = await tokenBalance(d, sideAta);
  const shares = sharesArg === "all" ? held : sharesArg; // "all" = the exact on-chain balance, no dust left
  if (shares <= 0n || shares > held) throw new LearnError("INSUFFICIENT_BALANCE", { unit: "shares", have: (Number(held) / 1e6).toFixed(2) });
  const q = await simulateSwapQuote({ client: d.pm.devnet, conn: d.conn.devnet, signer: keypair.publicKey, payer: t.publicKey, market, marketAccount: account, direction: sellDirection(side), amountIn: shares });
  if (!q.ok) throw new LearnError("INTERNAL");
  const usdcAta = ata(demoMint(d), keypair.publicKey);
  const before = await tokenBalance(d, usdcAta);
  const ixs = await buildSwapIxs({ client: d.pm.devnet, conn: d.conn.devnet, signer: keypair.publicKey, payer: t.publicKey, market, marketAccount: account, direction: sellDirection(side), amountIn: shares, minOutput: applySlippage(q.output, d.env.LEARN_SLIPPAGE_BPS) });
  const { tx } = await toVersionedTx(d.conn.devnet, t.publicKey, ixs);
  tx.sign([t, keypair]);
  let sig: string;
  try {
    sig = await sendAndConfirmRawTransaction(d.conn.devnet, Buffer.from(tx.serialize()), { commitment: "confirmed" });
  } catch (err) {
    d.log.warn({ err: String(err).slice(0, 300), mint: sideMint.toBase58() }, "learn sell failed");
    throw new LearnError(/SlippageExceeded|0x1771/.test(String(err)) ? "PRICE_MOVED" : "RPC_BUSY");
  }
  const received = (await tokenBalance(d, usdcAta)) - before;
  const fee = (received * 200n) / 9800n; // the 2% came off the gross amount
  await d.db.insert(trades).values({ userId, mode: "learn", marketId, side, kind: "sell", usdcIn: -received, sharesOut: -shares, fee, price: String(Number(received) / Number(shares)), txSig: sig });
  return { marketId, question: m.question, side, amountIn: shares, fee, sharesOut: received, avgPrice: Number(received) / Number(shares), sig, balanceAfter: await demoBalance(d, keypair.publicKey) };
}

export type Position = {
  marketId: string;
  question: string;
  side: "yes" | "no";
  shares: bigint;
  cost: bigint;
  value: bigint;
  price: number;
  closesAt: string;
  status: "open" | "closed" | "won" | "lost";
};

/** Positions = on-chain share balances across both practice and linked devnet wallets, valued at the live pool price. */
export async function learnPositions(d: Deps, userId: string): Promise<Position[]> {
  const traded = await d.db
    .select({ marketId: trades.marketId, side: trades.side, cost: sql<string>`sum(${trades.usdcIn})` })
    .from(trades)
    .where(and(eq(trades.userId, userId), eq(trades.mode, "learn")))
    .groupBy(trades.marketId, trades.side);
  if (!traded.length) return [];
  const ids = [...new Set(traded.map((t) => t.marketId).filter((x): x is string => Boolean(x)))];
  const rows = await d.db.select().from(markets).where(inArray(markets.id, ids));
  const live = await fetchLive(d, "devnet", rows.map((r) => r.marketPda));
  let owners = await devnetWalletPubkeys(d, userId);
  if (!owners.length) {
    const { keypair } = await demoWallet(d, userId);
    owners = [keypair.publicKey];
  }
  const out: Position[] = [];
  for (const t of traded) {
    const r = rows.find((x) => x.id === t.marketId);
    const v = r ? live.get(r.marketPda) : undefined;
    if (!r || !v || (t.side !== "yes" && t.side !== "no")) continue;
    const mint = new PublicKey(t.side === "yes" ? v.yesMint : v.noMint);
    const prog = (await d.conn.devnet.getAccountInfo(mint))?.owner ?? TOKEN_PROGRAM_ID;
    let shares = 0n;
    for (const owner of owners) shares += await tokenBalance(d, ata(mint, owner, prog));
    if (shares < 10_000n) continue; // under 0.01 share: dust, not a position
    // winningSide: 0 = not settled, 1 = YES, 2 = NO (checked on 2,201 resolved devnet markets, Dec 2).
    const price = v.resolved ? (v.winningSide === (t.side === "yes" ? 1 : 2) ? 1 : 0) : t.side === "yes" ? v.yesPrice : 1 - v.yesPrice;
    const status: Position["status"] = v.resolved ? (price === 1 ? "won" : "lost") : d.now() >= r.closesAt ? "closed" : "open";
    out.push({ marketId: r.id, question: r.question, side: t.side, shares, cost: BigInt(t.cost), value: BigInt(Math.round(Number(shares) * price)), price, closesAt: r.closesAt.toISOString(), status });
  }
  return out.sort((a, b) => a.closesAt.localeCompare(b.closesAt));
}

export async function openPositionCount(d: Deps, userId: string): Promise<number> {
  const [r] = await d.db
    .select({ n: sql<number>`count(distinct (${trades.marketId}, ${trades.side}))` })
    .from(trades)
    .innerJoin(markets, eq(markets.id, trades.marketId))
    .where(and(eq(trades.userId, userId), eq(trades.mode, "learn"), gte(markets.closesAt, d.now())));
  return Number(r?.n ?? 0);
}

export async function activity(d: Deps, userId: string, limit = 50) {
  return d.db
    .select({ id: trades.id, mode: trades.mode, kind: trades.kind, marketId: trades.marketId, question: markets.question, side: trades.side, usdcIn: trades.usdcIn, sharesOut: trades.sharesOut, fee: trades.fee, price: trades.price, txSig: trades.txSig, createdAt: trades.createdAt })
    .from(trades)
    .leftJoin(markets, eq(markets.id, trades.marketId))
    .where(eq(trades.userId, userId))
    .orderBy(desc(trades.createdAt))
    .limit(limit);
}

/** Pay one user's winning shares in one resolved market (treasury pays the fee). Recorded as kind "claim". */
async function claimOne(d: Deps, m: { id: string; marketPda: string }, account: MarketAccount, userId: string, outcome: "yes" | "no"): Promise<{ sig: string; received: bigint } | null> {
  const t = treasury(d);
  const { keypair } = await demoWallet(d, userId);
  const winAta = await outputAta(d.conn.devnet, buyDirection(outcome), account, keypair.publicKey);
  const shares = await tokenBalance(d, winAta);
  if (shares === 0n) return null;
  const usdcAta = ata(demoMint(d), keypair.publicKey);
  const before = await tokenBalance(d, usdcAta);
  const ix = await d.pm.devnet.ix.claimWinnings({ signer: keypair.publicKey, market: new PublicKey(m.marketPda) });
  const { tx } = await toVersionedTx(d.conn.devnet, t.publicKey, [ComputeBudgetProgram.setComputeUnitLimit({ units: CU.DEFAULT }), ix]);
  tx.sign([t, keypair]);
  const sig = await sendAndConfirmRawTransaction(d.conn.devnet, Buffer.from(tx.serialize()), { commitment: "confirmed" });
  const received = (await tokenBalance(d, usdcAta)) - before;
  await d.db.insert(trades).values({ userId, mode: "learn", marketId: m.id, side: outcome, kind: "claim", usdcIn: -received, sharesOut: -shares, fee: 0n, price: "1", txSig: sig });
  return { sig, received };
}

/**
 * Learn auto-claim after settlement (§5.3): every user who traded the winning side and still holds its shares
 * gets paid by the pm-AMM's claim instruction.
 */
export async function claimLearnWinnings(d: Deps, marketId: string, outcome: "yes" | "no"): Promise<number> {
  const [m] = await d.db.select().from(markets).where(eq(markets.id, marketId)).limit(1);
  if (!m) return 0;
  const account = (await d.pm.devnet.program.account.market.fetch(new PublicKey(m.marketPda))) as MarketAccount;
  const holders = await d.db
    .selectDistinct({ userId: trades.userId })
    .from(trades)
    .where(and(eq(trades.marketId, marketId), eq(trades.mode, "learn"), eq(trades.side, outcome)));
  let paid = 0;
  for (const { userId } of holders) {
    try {
      if (await claimOne(d, m, account, userId, outcome)) paid++;
    } catch (err) {
      d.log.error({ marketId, userId, err: String(err).slice(0, 300) }, "learn claim failed");
    }
  }
  if (paid) d.log.info({ marketId, paid }, "learn winnings paid");
  return paid;
}

/** claim_winnings: pay anything this user won that the automatic payout missed. Safe to repeat. */
export async function claimForUser(d: Deps, userId: string): Promise<{ marketId: string; question: string; received: bigint; sig: string }[]> {
  const rows = await d.db
    .selectDistinct({ id: markets.id, question: markets.question, marketPda: markets.marketPda, outcome: markets.outcome })
    .from(trades)
    .innerJoin(markets, eq(markets.id, trades.marketId))
    .where(and(eq(trades.userId, userId), eq(trades.mode, "learn"), eq(markets.status, "resolved"), sql`${trades.side} = ${markets.outcome}::text`));
  const out: { marketId: string; question: string; received: bigint; sig: string }[] = [];
  for (const m of rows) {
    if (m.outcome !== "yes" && m.outcome !== "no") continue;
    const account = (await d.pm.devnet.program.account.market.fetch(new PublicKey(m.marketPda))) as MarketAccount;
    const r = await claimOne(d, m, account, userId, m.outcome);
    if (r) out.push({ marketId: m.id, question: m.question, ...r });
  }
  return out;
}

export type LearnResult = {
  marketId: string;
  question: string;
  side: "yes" | "no";
  status: "won" | "lost" | "waiting";
  /** Demo dollars put in (buys), taken out early (sells) and paid at settlement (claims). */
  cost: bigint;
  sold: bigint;
  paid: bigint;
  pnl: bigint;
  closesAt: string;
  outcome: "yes" | "no" | null;
  claimSig: string | null;
  resolveSig: string | null;
  evidence: { price: number; publishTime: number; strike: number; url: string } | null;
};

/** "Did I win?": every market this user traded that has closed, newest first, with payout and proof. */
export async function learnResults(d: Deps, userId: string, limit = 10): Promise<LearnResult[]> {
  const rows = await d.db
    .select({
      marketId: trades.marketId,
      side: trades.side,
      cost: sql<string>`coalesce(sum(case when ${trades.kind} = 'buy' then ${trades.usdcIn} else 0 end), 0)`,
      sold: sql<string>`coalesce(sum(case when ${trades.kind} = 'sell' then -${trades.usdcIn} else 0 end), 0)`,
      paid: sql<string>`coalesce(sum(case when ${trades.kind} = 'claim' then -${trades.usdcIn} else 0 end), 0)`,
      claimSig: sql<string | null>`max(case when ${trades.kind} = 'claim' then ${trades.txSig} end)`,
      question: markets.question,
      marketPda: markets.marketPda,
      closesAt: markets.closesAt,
      status: markets.status,
      outcome: markets.outcome,
      resolveSig: markets.resolveSig,
      evidence: markets.evidence,
    })
    .from(trades)
    .innerJoin(markets, eq(markets.id, trades.marketId))
    .where(and(eq(trades.userId, userId), eq(trades.mode, "learn"), lte(markets.closesAt, d.now())))
    .groupBy(trades.marketId, trades.side, markets.question, markets.marketPda, markets.closesAt, markets.status, markets.outcome, markets.resolveSig, markets.evidence)
    .orderBy(desc(markets.closesAt))
    .limit(limit);

  const valid = rows.filter((r) => r.marketId && (r.side === "yes" || r.side === "no"));
  // Linked BYO devnet wallets hold winning shares on-chain until claimed by the user; count their 1:1 payout value.
  const linked = valid.length ? await linkedDevnetWallet(d, userId) : null;
  const wonLinked = linked ? valid.filter((r) => r.status === "resolved" && (r.outcome === "yes" || r.outcome === "no") && r.outcome === r.side) : [];
  const live = wonLinked.length ? await fetchLive(d, "devnet", [...new Set(wonLinked.map((r) => r.marketPda))]) : null;

  const out: LearnResult[] = [];
  for (const r of valid) {
    const side = r.side as "yes" | "no";
    const outcome = r.outcome === "yes" || r.outcome === "no" ? r.outcome : null;
    const status: LearnResult["status"] = r.status !== "resolved" || !outcome ? "waiting" : outcome === side ? "won" : "lost";
    const cost = BigInt(r.cost);
    const sold = BigInt(r.sold);
    let paid = BigInt(r.paid);
    if (status === "won" && linked && live) {
      const v = live.get(r.marketPda);
      if (v) {
        try {
          const mint = new PublicKey(side === "yes" ? v.yesMint : v.noMint);
          const prog = (await d.conn.devnet.getAccountInfo(mint))?.owner ?? TOKEN_PROGRAM_ID;
          paid += await tokenBalance(d, ata(mint, linked, prog));
        } catch (err) {
          d.log.warn({ marketId: r.marketId, err: String(err).slice(0, 200) }, "learnResults: linked wallet balance read failed");
        }
      }
    }
    const ev = r.evidence as { price?: number; publishTime?: number; strike?: number; url?: string } | null;
    out.push({
      marketId: r.marketId!,
      question: r.question,
      side,
      status,
      cost,
      sold,
      paid,
      pnl: paid + sold - cost,
      closesAt: r.closesAt.toISOString(),
      outcome,
      claimSig: r.claimSig,
      resolveSig: r.resolveSig,
      evidence: ev && typeof ev.price === "number" && typeof ev.publishTime === "number" ? { price: ev.price, publishTime: ev.publishTime, strike: Number(ev.strike), url: String(ev.url ?? "") } : null,
    });
  }
  return out;
}
