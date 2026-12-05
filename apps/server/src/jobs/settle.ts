/**
 * Price-market settlement (§5.3). After `resolveAfter`, read the Pyth price at exactly `closesAt`, refuse if
 * the confidence band is wider than 0.5% or the price is not from that second (retry next tick), decide the side,
 * store the evidence, resolve on-chain with Nana's authority, reclaim the seed liquidity, and (Learn) pay winners.
 * Idempotent: a market already resolved on-chain is only synced to the database.
 */
import { createHash } from "node:crypto";
import { PublicKey } from "@solana/web3.js";
import { keypairFromEnv, makeSigningClient, type MarketAccount } from "@nana/chain";
import { confidenceOk, priceAt } from "@nana/brain";
import { and, eq, inArray, isNotNull, lte, markets } from "@nana/db";
import type { Deps, Network } from "../deps.js";
import { claimLearnWinnings } from "../services/learn.js";

export type SettleResult = { id: string; status: "resolved" | "synced" | "waiting" | "failed"; outcome?: "yes" | "no"; sig?: string; note?: string };

export function decide(price: number, strike: number, comparator: string | null): "yes" | "no" {
  return (comparator === ">=" ? price >= strike : price > strike) ? "yes" : "no";
}

export async function settleDue(d: Deps, network: Network): Promise<SettleResult[]> {
  const due = await d.db
    .select()
    .from(markets)
    .where(and(eq(markets.network, network), eq(markets.kind, "price"), inArray(markets.status, ["open", "closed"]), lte(markets.resolveAfter, d.now()), isNotNull(markets.pythFeedId)));
  if (!due.length) return [];
  const keyEnv = network === "devnet" ? d.env.LEARN_AUTHORITY_KEY : d.env.REAL_AUTHORITY_KEY;
  if (!keyEnv) return due.map((m) => ({ id: m.id, status: "failed" as const, note: "authority key not set" }));
  if (!d.env.PYTH_API_KEY) return due.map((m) => ({ id: m.id, status: "waiting" as const, note: "PYTH_API_KEY not set" }));
  const client = makeSigningClient(d.conn[network], keypairFromEnv(keyEnv), d.env.PMAMM_PROGRAM_ID, d.usdcMint[network]);
  const out: SettleResult[] = [];

  for (const m of due) {
    try {
      const t = Math.floor(m.closesAt.getTime() / 1000);
      const { price, raw } = await priceAt(m.pythFeedId!, t, d.env.PYTH_API_KEY);
      if (Math.abs(price.publishTime - t) > 5) {
        out.push({ id: m.id, status: "waiting", note: `Pyth price is ${price.publishTime - t}s from close` });
        continue;
      }
      if (!confidenceOk(price)) {
        out.push({ id: m.id, status: "waiting", note: "confidence band too wide" });
        continue;
      }
      const strike = Number(m.strike);
      const outcome = decide(price.price, strike, m.comparator);
      const evidence = {
        source: "Pyth Benchmarks",
        url: `https://benchmarks.pyth.network/v1/updates/price/${t}?ids=${m.pythFeedId}&parsed=true`,
        feedId: m.pythFeedId,
        closesAt: m.closesAt.toISOString(),
        publishTime: price.publishTime,
        price: price.price,
        conf: price.conf,
        strike,
        comparator: m.comparator ?? ">",
        outcome,
        rawSha256: createHash("sha256").update(JSON.stringify(raw)).digest("hex"),
        decidedAt: d.now().toISOString(),
      };

      const pda = new PublicKey(m.marketPda);
      const account = (await d.pm[network].program.account.market.fetch(pda)) as MarketAccount;
      let sig: string | null = null;
      let status: SettleResult["status"] = "synced";
      if (!account.resolved) {
        sig = await client.send.resolveMarket(pda, outcome);
        status = "resolved";
      } else if (account.winningSide !== (outcome === "yes" ? 1 : 2)) {
        // Chain already says otherwise: never overwrite it; flag for a human.
        d.log.error({ id: m.id, chain: account.winningSide, ours: outcome }, "settlement mismatch with chain");
        out.push({ id: m.id, status: "failed", note: "chain already resolved to the other side" });
        continue;
      }
      await d.db.update(markets).set({ status: "resolved", outcome, evidence, ...(sig ? { resolveSig: sig } : {}) }).where(eq(markets.id, m.id));
      d.log.info({ id: m.id, outcome, price: price.price, strike, sig }, "market settled");

      // Nana's seed liquidity back (what LVR left of it). Not fatal if it fails; it can be retried.
      await client.send.claimLpResiduals(pda).catch((err: unknown) => d.log.warn({ id: m.id, err: String(err).slice(0, 200) }, "claimLpResiduals failed"));
      if (network === "devnet") await claimLearnWinnings(d, m.id, outcome);
      out.push({ id: m.id, status, outcome, ...(sig ? { sig } : {}) });
    } catch (err) {
      d.log.error({ id: m.id, err: String(err).slice(0, 300) }, "settlement failed");
      out.push({ id: m.id, status: "failed", note: String(err).slice(0, 200) });
    }
  }
  return out;
}
