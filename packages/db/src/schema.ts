/** Postgres schema (§10). Money is integer micro-units (bigint). */
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const micro = (name: string) => bigint(name, { mode: "bigint" });

export const userType = pgEnum("user_type", ["guest", "learner_child", "adult", "admin"]);
export const groupKind = pgEnum("group_kind", ["family", "class"]);
export const memberRole = pgEnum("member_role", ["owner", "member"]);
export const network = pgEnum("network", ["devnet", "mainnet"]);
export const walletKind = pgEnum("wallet_kind", ["demo", "linked"]);
export const marketKind = pgEnum("market_kind", ["price", "event"]);
export const category = pgEnum("category", ["crypto", "sports", "news", "culture"]);
export const marketStatus = pgEnum("market_status", ["open", "closed", "proposed", "resolved"]);
export const outcome = pgEnum("outcome", ["yes", "no"]);
export const intentKind = pgEnum("intent_kind", ["prediction_buy", "prediction_sell", "perp_open", "perp_close", "claim", "private_send"]);
export const intentStatus = pgEnum("intent_status", ["pending", "approved", "filled", "failed", "expired", "cancelled"]);
export const tradeMode = pgEnum("trade_mode", ["learn", "real"]);
export const perpDirection = pgEnum("perp_direction", ["up", "down"]);
export const paperStatus = pgEnum("paper_status", ["open", "closed", "liquidated"]);

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  type: userType("type").notNull(),
  nickname: text("nickname").notNull(),
  email: text("email").unique(),
  createdAt: ts("created_at").notNull().defaultNow(),
  realGateAt: ts("real_gate_at"),
  country: text("country"),
  ageAttested: boolean("age_attested").notNull().default(false),
  selfExcludedUntil: ts("self_excluded_until"),
  deletedAt: ts("deleted_at"),
  /** Set when the person proved they're a unique human with World ID (see world_ids). */
  humanVerifiedAt: ts("human_verified_at"),
});

/**
 * One World ID per profile and one profile per World ID. The nullifier is stable per person + app + action
 * (docs.world.org/world-id/concepts), so the unique pair stops one human from backing several profiles.
 * Stored as the decimal string World returns.
 */
export const worldIds = pgTable(
  "world_ids",
  {
    nullifier: text("nullifier").notNull(),
    action: text("action").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    credential: text("credential").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.nullifier, t.action] }), uniqueIndex("world_ids_user_action_uq").on(t.userId, t.action)],
);

export const groups = pgTable("groups", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  ownerUserId: uuid("owner_user_id").notNull().references(() => users.id),
  kind: groupKind("kind").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const groupMembers = pgTable(
  "group_members",
  {
    groupId: uuid("group_id").notNull().references(() => groups.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    role: memberRole("role").notNull(),
    seatCodeHash: text("seat_code_hash"),
    joinedAt: ts("joined_at"),
  },
  (t) => [primaryKey({ columns: [t.groupId, t.userId] }), uniqueIndex("group_members_seat_code_uq").on(t.seatCodeHash)],
);

export const wallets = pgTable(
  "wallets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    network: network("network").notNull(),
    pubkey: text("pubkey").notNull(),
    kind: walletKind("kind").notNull(),
    derivationIndex: integer("derivation_index"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("wallets_user_network_kind_uq").on(t.userId, t.network, t.kind),
    uniqueIndex("wallets_derivation_uq").on(t.derivationIndex),
  ],
);

export const limits = pgTable("limits", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  dailyCapUsd: micro("daily_cap_usd").notNull().default(sql`20000000`),
  perTradeCapUsd: micro("per_trade_cap_usd").notNull().default(sql`10000000`),
  pendingCapUsd: micro("pending_cap_usd"),
  pendingCapEffectiveAt: ts("pending_cap_effective_at"),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const markets = pgTable(
  "markets",
  {
    id: text("id").primaryKey(),
    network: network("network").notNull(),
    kind: marketKind("kind").notNull(),
    category: category("category").notNull(),
    question: text("question").notNull(),
    onchainName: text("onchain_name").notNull(),
    yesMeans: text("yes_means").notNull(),
    noMeans: text("no_means").notNull(),
    closesAt: ts("closes_at").notNull(),
    resolveAfter: ts("resolve_after").notNull(),
    pythFeedId: text("pyth_feed_id"),
    asset: text("asset"),
    strike: numeric("strike"),
    comparator: text("comparator"),
    sources: jsonb("sources").$type<{ name: string; url: string }[]>().notNull().default([]),
    ambiguityRule: text("ambiguity_rule").notNull().default("resolves_no"),
    createdBy: uuid("created_by").references(() => users.id),
    marketPda: text("market_pda").notNull(),
    marketId: bigint("market_id", { mode: "bigint" }).notNull(),
    createSig: text("create_sig").notNull(),
    seedUsdc: micro("seed_usdc").notNull(),
    status: marketStatus("status").notNull().default("open"),
    outcome: outcome("outcome"),
    evidence: jsonb("evidence"),
    resolveSig: text("resolve_sig"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("markets_network_status_closes_idx").on(t.network, t.status, t.closesAt), uniqueIndex("markets_pda_uq").on(t.network, t.marketPda)],
);

/** Periodic YES-odds snapshots sampled by the keeper for open markets (READY.md §2.2). */
export const marketOdds = pgTable(
  "market_odds",
  {
    marketId: text("market_id").notNull().references(() => markets.id, { onDelete: "cascade" }),
    at: ts("at").notNull(),
    yesPrice: numeric("yes_price").notNull(),
  },
  (t) => [primaryKey({ columns: [t.marketId, t.at] })],
);

export const intents = pgTable(
  "intents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id),
    kind: intentKind("kind").notNull(),
    network: network("network").notNull(),
    params: jsonb("params").notNull(),
    quote: jsonb("quote").notNull(),
    minOutput: micro("min_output"),
    reference: text("reference").notNull(),
    idemKey: text("idem_key").notNull().unique(),
    status: intentStatus("status").notNull().default("pending"),
    txSig: text("tx_sig"),
    error: text("error"),
    /**
     * Last transaction built for this intent (unsigned base64), the wallet it was built for, and the
     * block height after which it can no longer land. A re-POST inside that window gets the SAME bytes,
     * so one intent can only ever produce one swap at a time (§7.6).
     */
    builtTx: text("built_tx"),
    builtFor: text("built_for"),
    builtValidHeight: bigint("built_valid_height", { mode: "number" }),
    expiresAt: ts("expires_at").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("intents_user_status_idx").on(t.userId, t.status), uniqueIndex("intents_reference_uq").on(t.reference)],
);

export const trades = pgTable(
  "trades",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id),
    mode: tradeMode("mode").notNull(),
    marketId: text("market_id").references(() => markets.id),
    intentId: uuid("intent_id").references(() => intents.id),
    side: text("side").notNull(),
    /** buy (usdcIn > 0), sell (usdcIn < 0, shares sold), claim (winnings paid after settlement). */
    kind: text("kind").notNull().default("buy"),
    usdcIn: micro("usdc_in").notNull(),
    sharesOut: micro("shares_out").notNull(),
    fee: micro("fee").notNull(),
    price: numeric("price").notNull(),
    txSig: text("tx_sig").notNull().unique(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("trades_user_created_idx").on(t.userId, t.createdAt)],
);

export const paperPositions = pgTable(
  "paper_positions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id),
    asset: text("asset").notNull(),
    direction: perpDirection("direction").notNull(),
    collateral: numeric("collateral").notNull(),
    leverage: numeric("leverage").notNull(),
    entry: numeric("entry").notNull(),
    stop: numeric("stop").notNull(),
    tp: numeric("tp"),
    liq: numeric("liq").notNull(),
    feesPaid: numeric("fees_paid").notNull().default("0"),
    lastFeeAt: ts("last_fee_at"),
    status: paperStatus("status").notNull().default("open"),
    exit: numeric("exit"),
    pnl: numeric("pnl"),
    openedAt: ts("opened_at").notNull().defaultNow(),
    closedAt: ts("closed_at"),
  },
  (t) => [index("paper_positions_status_idx").on(t.status), index("paper_positions_user_idx").on(t.userId)],
);

export const realPerpPositions = pgTable("real_perp_positions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id),
  asset: text("asset").notNull(),
  direction: perpDirection("direction").notNull(),
  positionPda: text("position_pda").notNull(),
  requestPda: text("request_pda"),
  collateral: micro("collateral").notNull(),
  leverage: numeric("leverage").notNull(),
  status: text("status").notNull(),
  txSigs: jsonb("tx_sigs").$type<string[]>().notNull().default([]),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const brainCalls = pgTable(
  "brain_calls",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").references(() => users.id),
    asset: text("asset").notNull(),
    timeframe: text("timeframe").notNull(),
    marketId: text("market_id").references(() => markets.id),
    modelYes: numeric("model_yes"),
    marketYes: numeric("market_yes"),
    report: jsonb("report").notNull(),
    outcome: numeric("outcome"),
    brierModel: numeric("brier_model"),
    brierMarket: numeric("brier_market"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("brain_calls_market_idx").on(t.marketId)],
);

export const lessonsProgress = pgTable(
  "lessons_progress",
  {
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    lessonId: integer("lesson_id").notNull(),
    completedAt: ts("completed_at"),
    quiz: jsonb("quiz").$type<Record<string, { choice: number; correct: boolean }>>().notNull().default({}),
  },
  (t) => [primaryKey({ columns: [t.userId, t.lessonId] })],
);

export const learnTopups = pgTable(
  "learn_topups",
  {
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    amount: micro("amount").notNull(),
    txSig: text("tx_sig"),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] })],
);

export const objections = pgTable("objections", {
  id: uuid("id").primaryKey().defaultRandom(),
  marketId: text("market_id").notNull().references(() => markets.id),
  contact: text("contact"),
  text: text("text").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
  answeredAt: ts("answered_at"),
  answer: text("answer"),
});

/** Append-only: the migration revokes UPDATE/DELETE (see migrations/0001_audit_append_only.sql). */
export const auditLog = pgTable("audit_log", {
  id: uuid("id").primaryKey().defaultRandom(),
  actorUserId: uuid("actor_user_id").references(() => users.id),
  action: text("action").notNull(),
  target: text("target").notNull(),
  data: jsonb("data").notNull().default({}),
  createdAt: ts("created_at").notNull().defaultNow(),
});
