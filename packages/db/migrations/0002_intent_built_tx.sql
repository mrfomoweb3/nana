ALTER TABLE "intents" ADD COLUMN "built_tx" text;--> statement-breakpoint
ALTER TABLE "intents" ADD COLUMN "built_for" text;--> statement-breakpoint
ALTER TABLE "intents" ADD COLUMN "built_valid_height" bigint;