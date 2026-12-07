CREATE TABLE "board_games" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"bgg_id" integer,
	"title" text NOT NULL,
	"year" integer,
	"min_players" integer,
	"max_players" integer,
	"playing_time" integer,
	"rating" real,
	"thumbnail_url" text,
	"url" text,
	"source" text DEFAULT 'manual' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "venue_geocodes" (
	"key" text PRIMARY KEY NOT NULL,
	"lat" real,
	"lng" real,
	"geocoded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "google_sub" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "email" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "avatar_url" text;--> statement-breakpoint
ALTER TABLE "board_games" ADD CONSTRAINT "board_games_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "board_games_user_idx" ON "board_games" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "board_games_user_bgg_uid" ON "board_games" USING btree ("user_id","bgg_id");--> statement-breakpoint
CREATE INDEX "sessions_user_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_google_sub_unique" UNIQUE("google_sub");