import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

/**
 * Accounts: either a passwordless guest ("soft account") or linked to Google OAuth.
 * `tokenHash` holds the original guest/claim token hash; additional device sessions
 * live in `sessions`.
 */
export const users = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  googleSub: text("google_sub").unique(),
  email: text("email"),
  avatarUrl: text("avatar_url"),
  /** True once the user edits or clears their avatar so Google sign-in won't overwrite it. */
  avatarCustom: boolean("avatar_custom").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Multi-device session tokens (used by Google sign-in; guests also use users.token_hash). */
export const sessions = pgTable(
  "sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

/** A user's personal library: gear they own or activities they love. */
export const userActivities = pgTable(
  "user_activities",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    emoji: text("emoji"),
    category: text("category"),
    /** "own" = I have the gear (paddles, Catan). "love" = I'd love to do it. */
    kind: text("kind").$type<"own" | "love">().notNull().default("love"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("user_activities_user_idx").on(t.userId)],
);

/**
 * Scraped events. Times are Bay Area wall-clock (America/Los_Angeles):
 * `date` = YYYY-MM-DD, `startTime`/`endTime` = HH:mm.
 */
export const events = pgTable(
  "events",
  {
    id: text("id").primaryKey(),
    source: text("source").notNull(),
    sourceId: text("source_id").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    url: text("url").notNull(),
    imageUrl: text("image_url"),
    venue: text("venue"),
    address: text("address"),
    city: text("city"),
    neighborhood: text("neighborhood"),
    area: text("area"),
    lat: real("lat"),
    lng: real("lng"),
    date: text("date").notNull(),
    startTime: text("start_time"),
    endTime: text("end_time"),
    priceMin: real("price_min"),
    priceMax: real("price_max"),
    priceText: text("price_text"),
    isFree: boolean("is_free"),
    category: text("category"),
    tags: jsonb("tags").$type<string[]>().notNull().default([]),
    scrapedAt: timestamp("scraped_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("events_source_uid").on(t.source, t.sourceId),
    index("events_date_idx").on(t.date),
  ],
);

export const hangouts = pgTable("hangouts", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  description: text("description"),
  hostId: text("host_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  startDate: text("start_date").notNull(),
  endDate: text("end_date").notNull(),
  /** Minutes after midnight, e.g. 540 = 9:00 AM. */
  dayStartMin: integer("day_start_min").notNull().default(9 * 60),
  dayEndMin: integer("day_end_min").notNull().default(23 * 60),
  minDurationMin: integer("min_duration_min").notNull().default(120),
  status: text("status").$type<"open" | "locked">().notNull().default("open"),
  lockedOptionId: text("locked_option_id"),
  lockedDate: text("locked_date"),
  lockedStartMin: integer("locked_start_min"),
  lockedEndMin: integer("locked_end_min"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const participants = pgTable(
  "participants",
  {
    hangoutId: text("hangout_id")
      .notNull()
      .references(() => hangouts.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Slot keys like "2026-12-05T14:30" (30-minute slots, local time). */
    availability: jsonb("availability").$type<string[]>().notNull().default([]),
    respondedAt: timestamp("responded_at", { withTimezone: true }),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.hangoutId, t.userId] })],
);

/** A candidate activity inside a hangout. */
export const options = pgTable(
  "options",
  {
    id: text("id").primaryKey(),
    hangoutId: text("hangout_id")
      .notNull()
      .references(() => hangouts.id, { onDelete: "cascade" }),
    type: text("type").$type<"library" | "event" | "link" | "custom">().notNull(),
    title: text("title").notNull(),
    emoji: text("emoji"),
    description: text("description"),
    url: text("url"),
    imageUrl: text("image_url"),
    location: text("location"),
    priceText: text("price_text"),
    isFree: boolean("is_free"),
    /** Set for dated things (events, popups). */
    date: text("date"),
    startTime: text("start_time"),
    endTime: text("end_time"),
    /** True when the owner (below) has the gear. */
    hasGear: boolean("has_gear").notNull().default(false),
    /** Whose library item this came from (may differ from who added it to the hangout). */
    ownerId: text("owner_id").references(() => users.id, { onDelete: "set null" }),
    eventId: text("event_id"),
    addedBy: text("added_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("options_hangout_idx").on(t.hangoutId)],
);

export const votes = pgTable(
  "votes",
  {
    optionId: text("option_id")
      .notNull()
      .references(() => options.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** 2 = love, 1 = ok, -2 = nope */
    value: integer("value").notNull(),
  },
  (t) => [primaryKey({ columns: [t.optionId, t.userId] })],
);

export const scrapeRuns = pgTable("scrape_runs", {
  id: serial("id").primaryKey(),
  source: text("source").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  count: integer("count").notNull().default(0),
  error: text("error"),
});

/** Sub-table of a user's "Board games" category (imported from BoardGameGeek or added manually). */
export const boardGames = pgTable(
  "board_games",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    bggId: integer("bgg_id"),
    title: text("title").notNull(),
    year: integer("year"),
    minPlayers: integer("min_players"),
    maxPlayers: integer("max_players"),
    playingTime: integer("playing_time"),
    rating: real("rating"),
    thumbnailUrl: text("thumbnail_url"),
    url: text("url"),
    source: text("source").$type<"bgg" | "csv" | "manual">().notNull().default("manual"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("board_games_user_idx").on(t.userId),
    uniqueIndex("board_games_user_bgg_uid").on(t.userId, t.bggId),
  ],
);

/** Cached venue/address geocoding results so Nominatim is only queried once per unique address. */
export const venueGeocodes = pgTable("venue_geocodes", {
  key: text("key").primaryKey(),
  lat: real("lat"),
  lng: real("lng"),
  geocodedAt: timestamp("geocoded_at", { withTimezone: true }).notNull().defaultNow(),
});

export type User = typeof users.$inferSelect;
export type UserActivity = typeof userActivities.$inferSelect;
export type BoardGameRow = typeof boardGames.$inferSelect;
export type EventRow = typeof events.$inferSelect;
export type NewEventRow = typeof events.$inferInsert;
export type Hangout = typeof hangouts.$inferSelect;
export type Participant = typeof participants.$inferSelect;
export type OptionRow = typeof options.$inferSelect;
export type Vote = typeof votes.$inferSelect;
