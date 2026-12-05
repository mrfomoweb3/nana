/**
 * Key handling (§5.4). Demo wallets are devnet-only and derived from DEMO_WALLET_MASTER_SEED
 * with SLIP-0010 ed25519 (hardened only) at m/44'/501'/{n}'/0'.
 */
import { createHmac } from "node:crypto";
import { Keypair } from "@solana/web3.js";
import bs58 from "bs58";

const HARDENED = 0x80000000;

type Node = { key: Buffer; chainCode: Buffer };

function master(seed: Buffer): Node {
  const I = createHmac("sha512", "ed25519 seed").update(seed).digest();
  return { key: I.subarray(0, 32), chainCode: I.subarray(32) };
}

function child(parent: Node, index: number): Node {
  const data = Buffer.alloc(37);
  data[0] = 0;
  parent.key.copy(data, 1);
  data.writeUInt32BE((index | HARDENED) >>> 0, 33);
  const I = createHmac("sha512", parent.chainCode).update(data).digest();
  return { key: I.subarray(0, 32), chainCode: I.subarray(32) };
}

/** SLIP-0010 ed25519 derivation; every index is hardened. Path like "m/44'/501'/0'/0'". */
export function deriveEd25519(seed: Buffer, path: string): Node {
  const parts = path.split("/");
  if (parts[0] !== "m") throw new Error("path must start with m");
  let node = master(seed);
  for (const p of parts.slice(1)) {
    if (!p.endsWith("'")) throw new Error("ed25519 supports hardened indices only");
    const n = Number(p.slice(0, -1));
    if (!Number.isInteger(n) || n < 0 || n >= HARDENED) throw new Error(`bad index ${p}`);
    node = child(node, n);
  }
  return node;
}

export const demoPath = (n: number) => `m/44'/501'/${n}'/0'`;

/** Seed is hex (≥ 32 bytes). */
export function demoKeypair(masterSeedHex: string, index: number): Keypair {
  const seed = Buffer.from(masterSeedHex, "hex");
  if (seed.length < 32) throw new Error("DEMO_WALLET_MASTER_SEED must be ≥ 32 bytes hex");
  return Keypair.fromSeed(deriveEd25519(seed, demoPath(index)).key);
}

/** Load a keypair from env: base58 secret key or JSON byte array (solana-keygen format). */
export function keypairFromEnv(value: string): Keypair {
  const v = value.trim();
  const bytes = v.startsWith("[") ? Uint8Array.from(JSON.parse(v) as number[]) : bs58.decode(v);
  if (bytes.length !== 64) throw new Error("secret key must be 64 bytes");
  return Keypair.fromSecretKey(bytes);
}
