CREATE TABLE "market_odds" (
	"market_id" text NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"yes_price" numeric NOT NULL,
	CONSTRAINT "market_odds_market_id_at_pk" PRIMARY KEY("market_id","at")
);
--> statement-breakpoint
ALTER TABLE "market_odds" ADD CONSTRAINT "market_odds_market_id_markets_id_fk" FOREIGN KEY ("market_id") REFERENCES "public"."markets"("id") ON DELETE cascade ON UPDATE no action;