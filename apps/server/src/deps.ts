/** Process-wide dependencies, built once at startup. */
import { Connection } from "@solana/web3.js";
import pino from "pino";
import { loadEnv, type Env } from "@nana/config";
import { makeClient } from "@nana/chain";
import { createDb, type Db } from "@nana/db";

export type Network = "devnet" | "mainnet";

export type Deps = {
  env: Env;
  db: Db;
  log: pino.Logger;
  conn: Record<Network, Connection>;
  pm: Record<Network, ReturnType<typeof makeClient>>;
  usdcMint: Record<Network, string>;
  now: () => Date;
};

export const networkFor = (mode: "learn" | "real"): Network => (mode === "learn" ? "devnet" : "mainnet");

export function buildDeps(env: Env = loadEnv()): Deps {
  const log = pino({
    level: env.NODE_ENV === "production" ? "info" : "debug",
    // §13: never log secrets
    redact: { paths: ["*.key", "*.Key", "*.secret", "*.seed", "*.authorization", "req.headers.authorization", "headers.authorization", "*.token"], censor: "[redacted]" },
  });
  const conn = {
    devnet: new Connection(env.RPC_DEVNET_URL, "confirmed"),
    mainnet: new Connection(env.RPC_MAINNET_URL, "confirmed"),
  };
  const usdcMint = { devnet: env.USDC_DEVNET_MINT, mainnet: env.USDC_MAINNET_MINT };
  return {
    env,
    db: createDb(env.DATABASE_URL).db,
    log,
    conn,
    pm: {
      devnet: makeClient(conn.devnet, env.PMAMM_PROGRAM_ID, usdcMint.devnet),
      mainnet: makeClient(conn.mainnet, env.PMAMM_PROGRAM_ID, usdcMint.mainnet),
    },
    usdcMint,
    now: () => new Date(),
  };
}
