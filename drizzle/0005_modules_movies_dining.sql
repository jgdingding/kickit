ALTER TABLE "hangouts" ADD COLUMN IF NOT EXISTS "modules" jsonb DEFAULT '["activities"]'::jsonb NOT NULL;
--> statement-breakpoint
ALTER TABLE "hangouts" ADD COLUMN IF NOT EXISTS "preferred_theaters" jsonb DEFAULT '[]'::jsonb NOT NULL;
--> statement-breakpoint
ALTER TABLE "hangouts" ADD COLUMN IF NOT EXISTS "locked_option_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;
--> statement-breakpoint
ALTER TABLE "options" ADD COLUMN IF NOT EXISTS "module" text DEFAULT 'activities' NOT NULL;
--> statement-breakpoint
ALTER TABLE "options" ADD COLUMN IF NOT EXISTS "metadata" jsonb;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "user_restaurants" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"cuisine" text,
	"neighborhood" text,
	"city" text,
	"address" text,
	"price_tier" text,
	"rating" real,
	"list_type" text DEFAULT 'been' NOT NULL,
	"notes" text,
	"url" text,
	"place_id" text,
	"lat" real,
	"lng" real,
	"source" text DEFAULT 'manual' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "api_cache" (
	"key" text PRIMARY KEY NOT NULL,
	"provider" text NOT NULL,
	"payload" jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "api_usage" (
	"provider" text NOT NULL,
	"month" text NOT NULL,
	"calls" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "api_usage_provider_month_pk" PRIMARY KEY("provider","month")
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "user_restaurants" ADD CONSTRAINT "user_restaurants_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "user_restaurants_user_idx" ON "user_restaurants" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "api_cache_provider_idx" ON "api_cache" USING btree ("provider");
