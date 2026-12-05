ALTER TABLE "trades" ADD COLUMN "kind" text DEFAULT 'buy' NOT NULL;--> statement-breakpoint
UPDATE "trades" SET "kind" = 'sell' WHERE "usdc_in" < 0;
