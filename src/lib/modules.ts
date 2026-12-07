export type HangoutModule = "activities" | "movies" | "dining";

export const ALL_MODULES: readonly HangoutModule[] = ["activities", "movies", "dining"] as const;

export type MealType = "breakfast" | "brunch" | "lunch" | "dinner" | "drinks";

export type MealMeta = {
  key: MealType;
  label: string;
  emoji: string;
  /** Preferred start time (minutes from midnight). */
  idealStartMin: number;
  /** Standard start-time window [minStart, maxStart] (minutes from midnight). */
  stdStartMin: number;
  stdEndMin: number;
  /** Default dining duration (minutes). */
  durationMin: number;
  /** Suggested grid earliest/latest hours on /new. */
  defaultDayStartMin: number;
  defaultDayEndMin: number;
};

export const MEAL_TYPES: MealMeta[] = [
  {
    key: "breakfast",
    label: "Breakfast",
    emoji: "🥐",
    idealStartMin: 8 * 60 + 30,
    stdStartMin: 7 * 60 + 30,
    stdEndMin: 10 * 60,
    durationMin: 90,
    defaultDayStartMin: 7 * 60,
    defaultDayEndMin: 14 * 60,
  },
  {
    key: "brunch",
    label: "Brunch",
    emoji: "🥞",
    idealStartMin: 11 * 60,
    stdStartMin: 10 * 60,
    stdEndMin: 13 * 60,
    durationMin: 90,
    defaultDayStartMin: 9 * 60,
    defaultDayEndMin: 17 * 60,
  },
  {
    key: "lunch",
    label: "Lunch",
    emoji: "🥪",
    idealStartMin: 12 * 60 + 30,
    stdStartMin: 11 * 60 + 30,
    stdEndMin: 14 * 60,
    durationMin: 90,
    defaultDayStartMin: 10 * 60,
    defaultDayEndMin: 18 * 60,
  },
  {
    key: "dinner",
    label: "Dinner",
    emoji: "🍝",
    idealStartMin: 18 * 60 + 30,
    stdStartMin: 17 * 60 + 30,
    stdEndMin: 19 * 60 + 30,
    durationMin: 90,
    defaultDayStartMin: 16 * 60,
    defaultDayEndMin: 23 * 60,
  },
  {
    key: "drinks",
    label: "Drinks / Late",
    emoji: "🍸",
    idealStartMin: 20 * 60,
    stdStartMin: 19 * 60,
    stdEndMin: 22 * 60,
    durationMin: 90,
    defaultDayStartMin: 17 * 60,
    defaultDayEndMin: 24 * 60,
  },
];

export const MEAL_META: Record<MealType, MealMeta> = Object.fromEntries(
  MEAL_TYPES.map((m) => [m.key, m]),
) as Record<MealType, MealMeta>;

export function normalizeMealType(raw?: string | null): MealType | null {
  if (!raw) return null;
  return raw in MEAL_META ? (raw as MealType) : null;
}

export type ModuleMeta = {
  key: HangoutModule;
  label: string;
  shortLabel: string;
  emoji: string;
  description: string;
  sectionTitle: string;
};

export const MODULE_META: Record<HangoutModule, ModuleMeta> = {
  activities: {
    key: "activities",
    label: "Activities",
    shortLabel: "Activities",
    emoji: "🎯",
    description: "Group gear, board games, local events, or any link/idea",
    sectionTitle: "What to do",
  },
  movies: {
    key: "movies",
    label: "Movies",
    shortLabel: "Movies",
    emoji: "🎬",
    description: "In-theater movies, preferred Bay Area theaters & showtimes",
    sectionTitle: "What to watch",
  },
  dining: {
    key: "dining",
    label: "Dining out",
    shortLabel: "Dining",
    emoji: "🍽️",
    description: "Group Beli/saved spots & restaurant search by cuisine & rating",
    sectionTitle: "Where to eat",
  },
};

export type HangoutPresetKey = "general" | "movie" | "dining" | "dinner_movie";

export type HangoutPreset = {
  key: HangoutPresetKey;
  label: string;
  emoji: string;
  tagline: string;
  modules: HangoutModule[];
  defaultDayStartMin: number;
  defaultDayEndMin: number;
  defaultDurationMin: number;
  titleIdeas: string[];
};

export const HANGOUT_PRESETS: HangoutPreset[] = [
  {
    key: "general",
    label: "General",
    emoji: "🎉",
    tagline: "Events, gear, games & ideas",
    modules: ["activities"],
    defaultDayStartMin: 10 * 60,
    defaultDayEndMin: 23 * 60,
    defaultDurationMin: 120,
    titleIdeas: ["Weekend hang", "Pickleball + brunch", "Game night", "Birthday plans", "Dolores picnic", "Night out"],
  },
  {
    key: "movie",
    label: "Movie night",
    emoji: "🎬",
    tagline: "Movies, theaters & showtimes",
    modules: ["movies"],
    defaultDayStartMin: 16 * 60,
    defaultDayEndMin: 23 * 60,
    defaultDurationMin: 150,
    titleIdeas: ["Movie night", "IMAX outing", "Indie film night", "Weekend matinee", "Opening night"],
  },
  {
    key: "dining",
    label: "Dining out",
    emoji: "🍽️",
    tagline: "Beli lists & restaurant search",
    modules: ["dining"],
    defaultDayStartMin: 11 * 60,
    defaultDayEndMin: 22 * 60,
    defaultDurationMin: 120,
    titleIdeas: ["Dinner plans", "Weekend brunch", "Dim sum run", "Birthday dinner", "Food crawl", "Taco night"],
  },
  {
    key: "dinner_movie",
    label: "Dinner & a movie",
    emoji: "🍽️🎬",
    tagline: "Vote on both, paired itinerary",
    modules: ["dining", "movies"],
    defaultDayStartMin: 17 * 60,
    defaultDayEndMin: 23 * 60,
    defaultDurationMin: 240,
    titleIdeas: ["Dinner & a movie", "Friday night out", "Date night", "Double feature + bites"],
  },
];

export function normalizeModules(input?: readonly string[] | null): HangoutModule[] {
  if (!input?.length) return ["activities"];
  const set = new Set<HangoutModule>();
  for (const m of input) {
    if (m === "activities" || m === "movies" || m === "dining") set.add(m);
  }
  const ordered = ALL_MODULES.filter((m) => set.has(m));
  return ordered.length ? ordered : ["activities"];
}

export function defaultModuleForOptionType(type: string): HangoutModule {
  if (type === "movie") return "movies";
  if (type === "restaurant") return "dining";
  return "activities";
}

export function matchPreset(modules: readonly HangoutModule[]): HangoutPresetKey | null {
  const key = [...modules].sort().join(",");
  for (const p of HANGOUT_PRESETS) {
    if ([...p.modules].sort().join(",") === key) return p.key;
  }
  return null;
}
