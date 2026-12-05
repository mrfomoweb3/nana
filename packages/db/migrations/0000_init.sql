CREATE TYPE "public"."category" AS ENUM('crypto', 'sports', 'news', 'culture');--> statement-breakpoint
CREATE TYPE "public"."group_kind" AS ENUM('family', 'class');--> statement-breakpoint
CREATE TYPE "public"."intent_kind" AS ENUM('prediction_buy', 'prediction_sell', 'perp_open', 'perp_close', 'claim', 'private_send');--> statement-breakpoint
CREATE TYPE "public"."intent_status" AS ENUM('pending', 'approved', 'filled', 'failed', 'expired', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."market_kind" AS ENUM('price', 'event');--> statement-breakpoint
CREATE TYPE "public"."market_status" AS ENUM('open', 'closed', 'proposed', 'resolved');--> statement-breakpoint
CREATE TYPE "public"."member_role" AS ENUM('owner', 'member');--> statement-breakpoint
CREATE TYPE "public"."network" AS ENUM('devnet', 'mainnet');--> statement-breakpoint
CREATE TYPE "public"."outcome" AS ENUM('yes', 'no');--> statement-breakpoint
CREATE TYPE "public"."paper_status" AS ENUM('open', 'closed', 'liquidated');--> statement-breakpoint
CREATE TYPE "public"."perp_direction" AS ENUM('up', 'down');--> statement-breakpoint
CREATE TYPE "public"."trade_mode" AS ENUM('learn', 'real');--> statement-breakpoint
CREATE TYPE "public"."user_type" AS ENUM('guest', 'learner_child', 'adult', 'admin');--> statement-breakpoint
CREATE TYPE "public"."wallet_kind" AS ENUM('demo', 'linked');--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_user_id" uuid,
	"action" text NOT NULL,
	"target" text NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "brain_calls" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"asset" text NOT NULL,
	"timeframe" text NOT NULL,
	"market_id" text,
	"model_yes" numeric,
	"market_yes" numeric,
	"report" jsonb NOT NULL,
	"outcome" numeric,
	"brier_model" numeric,
	"brier_market" numeric,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "group_members" (
	"group_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "member_role" NOT NULL,
	"seat_code_hash" text,
	"joined_at" timestamp with time zone,
	CONSTRAINT "group_members_group_id_user_id_pk" PRIMARY KEY("group_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"owner_user_id" uuid NOT NULL,
	"kind" "group_kind" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "intents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" "intent_kind" NOT NULL,
	"network" "network" NOT NULL,
	"params" jsonb NOT NULL,
	"quote" jsonb NOT NULL,
	"min_output" bigint,
	"reference" text NOT NULL,
	"idem_key" text NOT NULL,
	"status" "intent_status" DEFAULT 'pending' NOT NULL,
	"tx_sig" text,
	"error" text,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "intents_idem_key_unique" UNIQUE("idem_key")
);
--> statement-breakpoint
CREATE TABLE "learn_topups" (
	"user_id" uuid NOT NULL,
	"day" date NOT NULL,
	"amount" bigint NOT NULL,
	"tx_sig" text,
	CONSTRAINT "learn_topups_user_id_day_pk" PRIMARY KEY("user_id","day")
);
--> statement-breakpoint
CREATE TABLE "lessons_progress" (
	"user_id" uuid NOT NULL,
	"lesson_id" integer NOT NULL,
	"completed_at" timestamp with time zone,
	"quiz" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "lessons_progress_user_id_lesson_id_pk" PRIMARY KEY("user_id","lesson_id")
);
--> statement-breakpoint
CREATE TABLE "limits" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"daily_cap_usd" bigint DEFAULT 20000000 NOT NULL,
	"per_trade_cap_usd" bigint DEFAULT 10000000 NOT NULL,
	"pending_cap_usd" bigint,
	"pending_cap_effective_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "markets" (
	"id" text PRIMARY KEY NOT NULL,
	"network" "network" NOT NULL,
	"kind" "market_kind" NOT NULL,
	"category" "category" NOT NULL,
	"question" text NOT NULL,
	"onchain_name" text NOT NULL,
	"yes_means" text NOT NULL,
	"no_means" text NOT NULL,
	"closes_at" timestamp with time zone NOT NULL,
	"resolve_after" timestamp with time zone NOT NULL,
	"pyth_feed_id" text,
	"asset" text,
	"strike" numeric,
	"comparator" text,
	"sources" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"ambiguity_rule" text DEFAULT 'resolves_no' NOT NULL,
	"created_by" uuid,
	"market_pda" text NOT NULL,
	"market_id" bigint NOT NULL,
	"create_sig" text NOT NULL,
	"seed_usdc" bigint NOT NULL,
	"status" "market_status" DEFAULT 'open' NOT NULL,
	"outcome" "outcome",
	"evidence" jsonb,
	"resolve_sig" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "objections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"market_id" text NOT NULL,
	"contact" text,
	"text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"answered_at" timestamp with time zone,
	"answer" text
);
--> statement-breakpoint
CREATE TABLE "paper_positions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"asset" text NOT NULL,
	"direction" "perp_direction" NOT NULL,
	"collateral" numeric NOT NULL,
	"leverage" numeric NOT NULL,
	"entry" numeric NOT NULL,
	"stop" numeric NOT NULL,
	"tp" numeric,
	"liq" numeric NOT NULL,
	"fees_paid" numeric DEFAULT '0' NOT NULL,
	"last_fee_at" timestamp with time zone,
	"status" "paper_status" DEFAULT 'open' NOT NULL,
	"exit" numeric,
	"pnl" numeric,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "real_perp_positions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"asset" text NOT NULL,
	"direction" "perp_direction" NOT NULL,
	"position_pda" text NOT NULL,
	"request_pda" text,
	"collateral" bigint NOT NULL,
	"leverage" numeric NOT NULL,
	"status" text NOT NULL,
	"tx_sigs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trades" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"mode" "trade_mode" NOT NULL,
	"market_id" text,
	"intent_id" uuid,
	"side" text NOT NULL,
	"usdc_in" bigint NOT NULL,
	"shares_out" bigint NOT NULL,
	"fee" bigint NOT NULL,
	"price" numeric NOT NULL,
	"tx_sig" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trades_tx_sig_unique" UNIQUE("tx_sig")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"type" "user_type" NOT NULL,
	"nickname" text NOT NULL,
	"email" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"real_gate_at" timestamp with time zone,
	"country" text,
	"age_attested" boolean DEFAULT false NOT NULL,
	"self_excluded_until" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "wallets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"network" "network" NOT NULL,
	"pubkey" text NOT NULL,
	"kind" "wallet_kind" NOT NULL,
	"derivation_index" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brain_calls" ADD CONSTRAINT "brain_calls_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brain_calls" ADD CONSTRAINT "brain_calls_market_id_markets_id_fk" FOREIGN KEY ("market_id") REFERENCES "public"."markets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_members" ADD CONSTRAINT "group_members_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_members" ADD CONSTRAINT "group_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "groups" ADD CONSTRAINT "groups_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intents" ADD CONSTRAINT "intents_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learn_topups" ADD CONSTRAINT "learn_topups_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lessons_progress" ADD CONSTRAINT "lessons_progress_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "limits" ADD CONSTRAINT "limits_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "markets" ADD CONSTRAINT "markets_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "objections" ADD CONSTRAINT "objections_market_id_markets_id_fk" FOREIGN KEY ("market_id") REFERENCES "public"."markets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paper_positions" ADD CONSTRAINT "paper_positions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "real_perp_positions" ADD CONSTRAINT "real_perp_positions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trades" ADD CONSTRAINT "trades_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trades" ADD CONSTRAINT "trades_market_id_markets_id_fk" FOREIGN KEY ("market_id") REFERENCES "public"."markets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trades" ADD CONSTRAINT "trades_intent_id_intents_id_fk" FOREIGN KEY ("intent_id") REFERENCES "public"."intents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallets" ADD CONSTRAINT "wallets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "brain_calls_market_idx" ON "brain_calls" USING btree ("market_id");--> statement-breakpoint
CREATE UNIQUE INDEX "group_members_seat_code_uq" ON "group_members" USING btree ("seat_code_hash");--> statement-breakpoint
CREATE INDEX "intents_user_status_idx" ON "intents" USING btree ("user_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "intents_reference_uq" ON "intents" USING btree ("reference");--> statement-breakpoint
CREATE INDEX "markets_network_status_closes_idx" ON "markets" USING btree ("network","status","closes_at");--> statement-breakpoint
CREATE UNIQUE INDEX "markets_pda_uq" ON "markets" USING btree ("network","market_pda");--> statement-breakpoint
CREATE INDEX "paper_positions_status_idx" ON "paper_positions" USING btree ("status");--> statement-breakpoint
CREATE INDEX "paper_positions_user_idx" ON "paper_positions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "trades_user_created_idx" ON "trades" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "wallets_user_network_kind_uq" ON "wallets" USING btree ("user_id","network","kind");--> statement-breakpoint
CREATE UNIQUE INDEX "wallets_derivation_uq" ON "wallets" USING btree ("derivation_index");