CREATE TABLE "world_ids" (
	"nullifier" text NOT NULL,
	"action" text NOT NULL,
	"user_id" uuid NOT NULL,
	"credential" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "world_ids_nullifier_action_pk" PRIMARY KEY("nullifier","action")
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "human_verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "world_ids" ADD CONSTRAINT "world_ids_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "world_ids_user_action_uq" ON "world_ids" USING btree ("user_id","action");