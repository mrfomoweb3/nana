import { z } from "zod";

/** Verified constants (NANA_BUILD.md §2.1). Same program on devnet and mainnet-beta. */
export const PMAMM_PROGRAM_ID = "GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y";
export const USDC_DEVNET_MINT = "3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ";
export const USDC_MAINNET_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const SWAP_FEE_BPS = 200;
export const USDC_DECIMALS = 6;
export const MICRO = 1_000_000n;

/** Pyth feed ids. VERIFY against https://www.pyth.network/developers/price-feed-ids (§2.4, open question 6). */
export const PYTH_FEEDS = {
  SOL: "0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d",
  BTC: "0xe62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43",
  ETH: "0xff61491a931112ddf1bd8147cd1b641375f79f5825126d665480874634fd0ace",
} as const;
export type Asset = keyof typeof PYTH_FEEDS;
export const ASSETS = ["SOL", "BTC", "ETH"] as const satisfies readonly Asset[];

const bool = (def: boolean) =>
  z
    .enum(["true", "false", "1", "0"])
    .optional()
    .transform((v) => (v === undefined ? def : v === "true" || v === "1"));

const int = (def: number) => z.coerce.number().int().nonnegative().default(def);

const csv = (def: string) =>
  z
    .string()
    .default(def)
    .transform((s) =>
      s
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean),
    );

export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(8787),
  APP_URL: z.url(),
  WEB_URL: z.url(),

  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),

  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.url(),
  EMAIL_FROM: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),

  RPC_DEVNET_URL: z.url().default("https://api.devnet.solana.com"),
  RPC_MAINNET_URL: z.url().default("https://api.mainnet-beta.solana.com"),
  RPC_MAINNET_FALLBACK_URL: z.url().optional(),

  /** Optional: Pyth Benchmarks/Hermes are paid. Without it: candles from Coinbase, prices from Pyth on-chain. */
  PYTH_API_KEY: z.string().min(1).optional(),

  PMAMM_PROGRAM_ID: z.string().default(PMAMM_PROGRAM_ID),
  USDC_DEVNET_MINT: z.string().default(USDC_DEVNET_MINT),
  USDC_MAINNET_MINT: z.string().default(USDC_MAINNET_MINT),

  LEARN_TREASURY_KEY: z.string().optional(),
  LEARN_AUTHORITY_KEY: z.string().optional(),
  DEMO_WALLET_MASTER_SEED: z.string().optional(),
  REAL_AUTHORITY_KEY: z.string().optional(),

  LEARN_START_USDC: int(1000),
  LEARN_SLIPPAGE_BPS: int(100),
  REAL_SLIPPAGE_BPS: int(150),
  REAL_SEED_USDC_PER_MARKET: int(25),
  MAX_REAL_MARKETS_PER_DAY: int(4),
  MAX_LIVE_EVENT_MARKETS: int(6),
  EVENT_OBJECTION_WINDOW_MIN: int(60),
  GEO_BLOCKED_COUNTRIES: csv("US"),

  FEATURE_REAL_MODE: bool(true),
  FEATURE_REAL_PERPS: bool(false),
  FEATURE_GLOAM: bool(false),
  TRADING_PAUSED: bool(false),
  /** Run the in-process keeper (markets + settlement). On in production only, so dev never spends devnet SOL by surprise. */
  KEEPER_ENABLED: bool(false),
  /** Coins that get a rolling hourly "above $X at HH:00 UTC" market (PRD M1). Each market costs ~0.028 devnet SOL of rent. */
  HOURLY_ASSETS: z
    .string()
    .default("SOL,BTC,ETH")
    .transform((s) => s.split(",").map((x) => x.trim().toUpperCase()).filter(Boolean))
    .pipe(z.array(z.enum(["SOL", "BTC", "ETH"]))),
  /** Older daily 16:00 UTC ladders (3 strikes per coin). Off by default: hourly markets replace them. */
  DAILY_LADDERS: bool(false),

  JUP_PERPS_PROGRAM_ID: z.string().optional(), // VERIFY §2.5
  JUP_JLP_POOL: z.string().optional(), // VERIFY §2.5
  GLOAM_API_KEY: z.string().optional(),
  ALERT_WEBHOOK_URL: z.url().optional(),
  /** World ID 4.0 ("one human, one profile"). All three from developer.world.org; off unless all are set. */
  WORLD_APP_ID: z.string().startsWith("app_").optional(),
  WORLD_RP_ID: z.string().startsWith("rp_").optional(),
  WORLD_RP_SIGNING_KEY: z.string().min(1).optional(),
  WORLD_ACTION: z.string().min(1).default("nana-one-human"),
  /** "staging" = test with simulator.worldcoin.org. */
  WORLD_ENV: z.enum(["production", "staging"]).default("production"),
  ADMIN_EMAILS: csv(""),
  /** Local testing only: accept "Bearer dev:<userId>". Refused when NODE_ENV=production. */
  NANA_DEV_AUTH: bool(false),
}).refine((e) => !(e.NODE_ENV === "production" && e.NANA_DEV_AUTH), { message: "NANA_DEV_AUTH must be off in production", path: ["NANA_DEV_AUTH"] });

export type Env = z.infer<typeof envSchema>;

/** Parse env; throws with a readable list of problems (app must refuse to start). Never prints values. */
export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`);
    throw new Error(`Invalid environment:\n${lines.join("\n")}`);
  }
  return parsed.data;
}

/** Hard limits (§4.3), in micro-units where money. */
export const LIMITS = {
  learn: { perTrade: 100n * MICRO, perPerp: 100n * MICRO, daily: 500n * MICRO, openPositions: 20, pendingIntents: Infinity },
  real: { perTradeDefault: 10n * MICRO, perTradeMax: 100n * MICRO, perPerpMin: 10n * MICRO, perPerpMax: 100n * MICRO, dailyDefault: 20n * MICRO, dailyMax: 500n * MICRO, openPositions: 10, pendingIntents: 3 },
  leverage: { min: 1.1, max: 2 },
  minRealTrade: 1n * MICRO,
  /** Trading stops this long before a market closes (PRD §9), so nobody trades on a price that is already known. */
  tradeCutoffMs: 5 * 60_000,
} as const;
