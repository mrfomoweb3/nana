/**
 * Creates Nana's devnet keys (§5.4) once. Secrets go to ~/nana-keys/devnet.env (mode 600, outside the repo)
 * and are appended to apps/server/.env if missing. Prints PUBLIC keys only.
 * Run: npx tsx scripts/keys-new.ts
 * The mainnet authority (REAL_AUTHORITY_KEY) is made separately, when you are ready to fund it.
 */
import { randomBytes } from "node:crypto";
import { appendFileSync, chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { Keypair } from "@solana/web3.js";
import bs58 from "bs58";
import { demoKeypair } from "@nana/chain";

const dir = join(homedir(), "nana-keys");
const file = join(dir, "devnet.env");
const envFile = "apps/server/.env";

const read = (p: string) => (existsSync(p) ? readFileSync(p, "utf8") : "");
const has = (text: string, k: string) => new RegExp(`^${k}=.+`, "m").test(text);
const get = (text: string, k: string) => new RegExp(`^${k}=(.+)$`, "m").exec(text)?.[1];

mkdirSync(dir, { recursive: true, mode: 0o700 });
let saved = read(file);
const add = (k: string, v: string) => {
  if (has(saved, k)) return;
  saved += `${k}=${v}\n`;
};
add("LEARN_TREASURY_KEY", bs58.encode(Keypair.generate().secretKey));
add("LEARN_AUTHORITY_KEY", bs58.encode(Keypair.generate().secretKey));
add("DEMO_WALLET_MASTER_SEED", randomBytes(32).toString("hex"));
writeFileSync(file, saved, { mode: 0o600 });
chmodSync(file, 0o600);

let env = read(envFile);
for (const k of ["LEARN_TREASURY_KEY", "LEARN_AUTHORITY_KEY", "DEMO_WALLET_MASTER_SEED"]) {
  if (!has(env, k)) {
    appendFileSync(envFile, `${env.endsWith("\n") || !env ? "" : "\n"}${k}=${get(saved, k)}\n`);
    env = read(envFile);
  }
}

const pub = (k: string) => Keypair.fromSecretKey(bs58.decode(get(saved, k)!)).publicKey.toBase58();
console.log("Saved secrets to", file, "(mode 600). Public keys:");
console.log("  LEARN_TREASURY  ", pub("LEARN_TREASURY_KEY"));
console.log("  LEARN_AUTHORITY ", pub("LEARN_AUTHORITY_KEY"));
console.log("  demo wallet #0  ", demoKeypair(get(saved, "DEMO_WALLET_MASTER_SEED")!, 0).publicKey.toBase58());
