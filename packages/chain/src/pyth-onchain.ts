/**
 * Pyth prices read straight from Solana (free; no Pyth API key).
 * Pyth's push oracle keeps one PriceUpdateV2 account per feed, updated by Pyth.
 * Address and layout verified against @pythnetwork/pyth-solana-receiver@0.17.0:
 * - PDA seeds: [u16 LE shard id, 32-byte feed id], program pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT
 * - PriceUpdateV2: disc(8) | writeAuthority(32) | VerificationLevel enum (Partial{u8} | Full)
 *   | PriceFeedMessage { feedId[32], price i64, conf u64, exponent i32, publishTime i64,
 *     prevPublishTime i64, emaPrice i64, emaConf u64 } | postedSlot u64
 */
import { Connection, PublicKey } from "@solana/web3.js";

export const PYTH_PUSH_ORACLE = new PublicKey("pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT");
/** The push oracle derives the address; the account's data is owned by Pyth's receiver program. */
export const PYTH_RECEIVER = new PublicKey("rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ");

export function pythFeedAccount(feedIdHex: string, shard = 0): PublicKey {
  const id = Buffer.from(feedIdHex.replace(/^0x/, ""), "hex");
  if (id.length !== 32) throw new Error("feed id must be 32 bytes");
  const s = Buffer.alloc(2);
  s.writeUInt16LE(shard, 0);
  return PublicKey.findProgramAddressSync([s, id], PYTH_PUSH_ORACLE)[0];
}

export type OnchainPrice = {
  feedId: string;
  price: number;
  conf: number;
  publishTime: number;
  emaPrice: number;
  /** Full = all guardian signatures checked. Partial = fewer. */
  verification: "full" | "partial";
  postedSlot: number;
  account: string;
};

export function decodePriceUpdateV2(data: Buffer, account = ""): OnchainPrice {
  let o = 8 + 32;
  const tag = data.readUInt8(o);
  o += 1;
  if (tag === 0) o += 1; // Partial { numSignatures: u8 }
  else if (tag !== 1) throw new Error("unknown verification level");
  const feedId = `0x${data.subarray(o, o + 32).toString("hex")}`;
  o += 32;
  const price = data.readBigInt64LE(o);
  const conf = data.readBigUInt64LE(o + 8);
  const expo = data.readInt32LE(o + 16);
  const publishTime = data.readBigInt64LE(o + 20);
  const ema = data.readBigInt64LE(o + 36);
  const postedSlot = data.readBigUInt64LE(o + 52);
  const scale = 10 ** expo;
  return {
    feedId,
    price: Number(price) * scale,
    conf: Number(conf) * scale,
    publishTime: Number(publishTime),
    emaPrice: Number(ema) * scale,
    verification: tag === 1 ? "full" : "partial",
    postedSlot: Number(postedSlot),
    account,
  };
}

/** Latest on-chain price for a feed. Throws if the account is missing or the feed id doesn't match. */
export async function readPythOnchain(conn: Connection, feedIdHex: string, shard = 0): Promise<OnchainPrice & { slot: number }> {
  const acct = pythFeedAccount(feedIdHex, shard);
  const r = await conn.getAccountInfoAndContext(acct, "confirmed");
  if (!r.value) throw new Error(`no Pyth account for ${feedIdHex}`);
  if (!r.value.owner.equals(PYTH_RECEIVER)) throw new Error("Pyth account has the wrong owner");
  const p = decodePriceUpdateV2(r.value.data, acct.toBase58());
  if (p.feedId.toLowerCase() !== `0x${feedIdHex.replace(/^0x/, "")}`.toLowerCase()) throw new Error("feed id mismatch");
  return { ...p, slot: r.context.slot };
}
