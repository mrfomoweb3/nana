import { Keypair } from "@solana/web3.js";
import bs58 from "bs58";
import { describe, expect, it } from "vitest";
import { demoKeypair, deriveEd25519, keypairFromEnv } from "./keys.js";

describe("SLIP-0010 ed25519 (official test vector 1)", () => {
  const seed = Buffer.from("000102030405060708090a0b0c0d0e0f", "hex");
  it("master", () => {
    const n = deriveEd25519(seed, "m");
    expect(n.key.toString("hex")).toBe("2b4be7f19ee27bbf30c667b642d5f4aa69fd169872f8fc3059c08ebae2eb19e7");
    expect(n.chainCode.toString("hex")).toBe("90046a93de5380a72b5e45010748567d5ea02bbf6522f979e05c0d8d8ca9fffb");
  });
  it("m/0'", () => {
    const n = deriveEd25519(seed, "m/0'");
    expect(n.key.toString("hex")).toBe("68e0fe46dfb67e368c75379acec591dad19df3cde26e63b93a8e704f1dade7a3");
    expect(n.chainCode.toString("hex")).toBe("8b59aa11380b624e81507a27fedda59fea6d0b779a778918a2fd3590e16e9c69");
  });
  it("m/0'/1'/2'/2'/1000000000'", () => {
    const n = deriveEd25519(seed, "m/0'/1'/2'/2'/1000000000'");
    expect(n.key.toString("hex")).toBe("8f94d394a8e8fd6b1bc2f3f49f5c47e385281d5c17e65324b0f62483e37e8793");
  });
  it("rejects non-hardened", () => {
    expect(() => deriveEd25519(seed, "m/0")).toThrow();
  });
});

describe("demo wallets", () => {
  const seedHex = "11".repeat(32);
  it("deterministic and distinct per index", () => {
    const a = demoKeypair(seedHex, 0).publicKey.toBase58();
    expect(demoKeypair(seedHex, 0).publicKey.toBase58()).toBe(a);
    expect(demoKeypair(seedHex, 1).publicKey.toBase58()).not.toBe(a);
  });
  it("rejects short seeds", () => {
    expect(() => demoKeypair("11", 0)).toThrow();
  });
  it("loads keypairs from base58 or JSON", () => {
    const k = Keypair.generate();
    expect(keypairFromEnv(bs58.encode(k.secretKey)).publicKey.equals(k.publicKey)).toBe(true);
    expect(keypairFromEnv(JSON.stringify([...k.secretKey])).publicKey.equals(k.publicKey)).toBe(true);
  });
});
