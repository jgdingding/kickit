import { z } from "zod";

export const ActivityBody = z.object({
  title: z.string().trim().min(1).max(80),
  emoji: z.string().trim().max(8).nullish(),
  category: z.string().trim().max(30).nullish(),
  kind: z.enum(["own", "love"]).default("love"),
  notes: z.string().trim().max(300).nullish(),
});

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD");
const time = z.string().regex(/^\d{2}:\d{2}$/, "Expected HH:mm");
export const HangoutModuleSchema = z.enum(["activities", "movies", "dining"]);
export const MealTypeSchema = z.enum(["breakfast", "brunch", "lunch", "dinner", "drinks"]);

export const CreateHangoutBody = z
  .object({
    title: z.string().trim().min(1).max(80),
    description: z.string().trim().max(500).nullish(),
    startDate: date,
    endDate: date,
    dayStartMin: z.number().int().min(0).max(1440).default(540),
    dayEndMin: z.number().int().min(0).max(1440).default(1380),
    minDurationMin: z.number().int().min(30).max(720).default(120),
    modules: z.array(HangoutModuleSchema).min(1).max(3).optional(),
    preferredTheaters: z.array(z.string().trim().min(1).max(120)).max(20).optional(),
    mealType: MealTypeSchema.nullish(),
    hostName: z.string().trim().min(1).max(40).nullish(),
  })
  .refine((b) => b.endDate >= b.startDate, { message: "End date must be after start date", path: ["endDate"] })
  .refine((b) => b.dayEndMin > b.dayStartMin, { message: "Day end must be after day start", path: ["dayEndMin"] });

export const BoardGameBody = z.object({
  title: z.string().trim().min(1).max(120),
  year: z.number().int().min(1800).max(2100).nullish(),
  minPlayers: z.number().int().min(1).max(99).nullish(),
  maxPlayers: z.number().int().min(1).max(99).nullish(),
  playingTime: z.number().int().min(1).max(1440).nullish(),
  url: z.string().trim().url().max(500).nullish().or(z.literal("")),
});

export const BggImportBody = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("collection"),
    username: z.string().trim().min(1).max(60),
    ownedOnly: z.boolean().default(true),
  }),
  z.object({
    mode: z.literal("geeklist"),
    geeklist: z.string().trim().min(1).max(200),
  }),
  z.object({
    mode: z.literal("csv"),
    csv: z.string().min(1).max(2_000_000),
    ownedOnly: z.boolean().default(true),
  }),
]);

export const OptionMetadataSchema = z
  .object({
    tmdbId: z.number().int().positive().nullish(),
    runtimeMin: z.number().int().min(1).max(600).nullish(),
    theater: z.string().trim().max(120).nullish(),
    format: z.string().trim().max(60).nullish(),
    year: z.number().int().min(1880).max(2100).nullish(),
    placeId: z.string().trim().max(120).nullish(),
    cuisine: z.string().trim().max(80).nullish(),
    reviewCount: z.number().int().min(0).nullish(),
    priceLevel: z.string().trim().max(10).nullish(),
    neighborhood: z.string().trim().max(80).nullish(),
    area: z.string().trim().max(60).nullish(),
    address: z.string().trim().max(240).nullish(),
    lat: z.number().min(-90).max(90).nullish(),
    lng: z.number().min(-180).max(180).nullish(),
    beliScore: z.number().min(0).max(10).nullish(),
    beliList: z.enum(["been", "want_to_try"]).nullish(),
    rating: z.number().min(0).max(10).nullish(),
  })
  .nullish();

export const OptionBody = z.object({
  type: z.enum(["library", "event", "link", "custom", "movie", "restaurant"]),
  module: HangoutModuleSchema.optional(),
  title: z.string().trim().min(1).max(140),
  emoji: z.string().trim().max(8).nullish(),
  description: z.string().trim().max(1000).nullish(),
  url: z.string().trim().url().max(1000).nullish().or(z.literal("")),
  imageUrl: z.string().trim().url().max(1000).nullish().or(z.literal("")),
  location: z.string().trim().max(200).nullish(),
  priceText: z.string().trim().max(60).nullish(),
  isFree: z.boolean().nullish(),
  date: date.nullish().or(z.literal("")),
  startTime: time.nullish().or(z.literal("")),
  endTime: time.nullish().or(z.literal("")),
  hasGear: z.boolean().default(false),
  /** Whose library item this is (must be a participant). Defaults to the person adding it. */
  ownerId: z.string().max(32).nullish(),
  eventId: z.string().max(64).nullish(),
  metadata: OptionMetadataSchema,
});

export const RestaurantBody = z.object({
  name: z.string().trim().min(1).max(140),
  cuisine: z.string().trim().max(80).nullish(),
  neighborhood: z.string().trim().max(80).nullish(),
  city: z.string().trim().max(80).nullish(),
  address: z.string().trim().max(240).nullish(),
  priceTier: z.enum(["$", "$$", "$$$", "$$$$"]).nullish().or(z.literal("")),
  rating: z.number().min(0).max(10).nullish(),
  listType: z.enum(["been", "want_to_try"]).default("been"),
  notes: z.string().trim().max(500).nullish(),
  url: z.string().trim().url().max(500).nullish().or(z.literal("")),
  placeId: z.string().trim().max(120).nullish(),
  lat: z.number().min(-90).max(90).nullish(),
  lng: z.number().min(-180).max(180).nullish(),
  source: z.enum(["beli_csv", "google_places", "manual"]).default("manual"),
});

export const RestaurantCsvMappingSchema = z.object({
  name: z.number().int().min(0),
  listType: z.number().int().min(-1).optional(),
  rating: z.number().int().min(-1).optional(),
  cuisine: z.number().int().min(-1).optional(),
  neighborhood: z.number().int().min(-1).optional(),
  city: z.number().int().min(-1).optional(),
  address: z.number().int().min(-1).optional(),
  priceTier: z.number().int().min(-1).optional(),
  notes: z.number().int().min(-1).optional(),
  url: z.number().int().min(-1).optional(),
});

export const RestaurantImportBody = z.object({
  csv: z.string().min(1).max(3_000_000),
  defaultListType: z.enum(["been", "want_to_try"]).default("been"),
  mapping: RestaurantCsvMappingSchema.optional(),
});
