export type CategoryKey =
  | "music"
  | "nightlife"
  | "food"
  | "arts"
  | "comedy"
  | "outdoors"
  | "sports"
  | "games"
  | "markets"
  | "film"
  | "learning"
  | "wellness"
  | "family"
  | "other";

export const CATEGORIES: Record<CategoryKey, { label: string; emoji: string }> = {
  music: { label: "Music", emoji: "🎶" },
  nightlife: { label: "Nightlife", emoji: "🪩" },
  food: { label: "Food & Drink", emoji: "🍜" },
  arts: { label: "Arts", emoji: "🎨" },
  comedy: { label: "Comedy", emoji: "😂" },
  outdoors: { label: "Outdoors", emoji: "🌲" },
  sports: { label: "Sports", emoji: "🏓" },
  games: { label: "Games", emoji: "🎲" },
  markets: { label: "Fairs & Markets", emoji: "🎪" },
  film: { label: "Film", emoji: "🎬" },
  learning: { label: "Talks & Workshops", emoji: "🧠" },
  wellness: { label: "Wellness", emoji: "🧘" },
  family: { label: "All Ages", emoji: "🎈" },
  other: { label: "Other", emoji: "✨" },
};

const RULES: [CategoryKey, RegExp][] = [
  ["comedy", /\b(comedy|comedian|stand[- ]?up|improv|open mic comedy)\b/i],
  [
    "nightlife",
    /\b(nightclub|night\s*club|club\s+night|clubbing|rave|edm|techno|house\s+music|dj\s+set|dance\s+party|afterparty|after[- ]?hours|bar\s+crawl|pub\s+crawl|late[- ]?night|nightlife|speakeasy|drag\s+show)\b/i,
  ],
  ["music", /\b(concert|live music|band|jazz|orchestra|symphony|music|tour|festival|singer|hip hop|rap|rock|indie|acoustic|choir|opera|dj)\b/i],
  ["markets", /\b(street fair|fair|market|flea|pop[- ]?up|bazaar|craft fair|holiday market|night market|block party|festival|holiday (?:sale|shopping|mart|mercantile)|mercantile|mart|swap|thrift|vintage|sample sale|open studios|makers)\b/i],
  ["food", /\b(food|beer|wine|brew|tasting|dinner|brunch|coffee|cocktail|happy hour|taco|pizza|ramen|eat|drink|chef)\b/i],
  ["film", /\b(film|movie|cinema|screening)\b/i],
  ["arts", /\b(art|arts|gallery|museum|exhibit|exhibition|theater|theatre|dance|ballet|nutcracker|poetry|photography|sculpture|mural|chorus|musical|pageant|sfmoma|banksy|cabaret|burlesque|drag)\b/i],
  ["sports", /\b(warriors|giants|49ers|valkyries|earthquakes|sharks|game day|pickleball|tennis|basketball|soccer|run|5k|marathon|yoga|climb|bike|skate|volleyball|roller\s+disco)\b/i],
  ["outdoors", /\b(hike|hiking|park|garden|beach|outdoor|nature|picnic|walk|kayak|camp)\b/i],
  ["games", /\b(board game|trivia|game night|bingo|arcade|chess|karaoke|bowling|escape room|puzzle)\b/i],
  ["learning", /\b(talk|lecture|workshop|class|panel|book|author|reading|seminar|meetup|hackathon)\b/i],
  ["wellness", /\b(meditation|wellness|sound bath|breathwork|yoga)\b/i],
  ["family", /\b(kids|family|children|all ages|santa|ice rink|skating|tree lighting|menorah|holiday tree|storytime)\b/i],
];

/** True for events starting between 5:00 AM and 4:59 PM local time. */
export function isDaytime(startTime: string | null | undefined): boolean {
  if (!startTime) return false;
  return startTime >= "05:00" && startTime < "17:00";
}

export function categorize(...texts: (string | null | undefined)[]): CategoryKey {
  return categorizeEvent(texts, {});
}

export function categorizeEvent(
  texts: (string | null | undefined)[],
  opts: { startTime?: string | null } = {},
): CategoryKey {
  const t = texts.filter(Boolean).join(" ");
  const daytime = isDaytime(opts.startTime);
  for (const [key, re] of RULES) {
    if (key === "nightlife" && daytime) continue;
    if (re.test(t)) return key;
  }
  return "other";
}

export function categoryEmoji(key: string | null | undefined): string {
  return CATEGORIES[(key as CategoryKey) ?? "other"]?.emoji ?? "✨";
}

/** Quick-pick chips for building a personal library. */
export const QUICK_ACTIVITIES: { title: string; emoji: string; category: CategoryKey; kind: "own" | "love" }[] = [
  { title: "Pickleball", emoji: "🏓", category: "sports", kind: "own" },
  { title: "Board games", emoji: "🎲", category: "games", kind: "own" },
  { title: "Spikeball", emoji: "🟡", category: "sports", kind: "own" },
  { title: "Frisbee", emoji: "🥏", category: "sports", kind: "own" },
  { title: "Video games", emoji: "🎮", category: "games", kind: "own" },
  { title: "Volleyball", emoji: "🏐", category: "sports", kind: "own" },
  { title: "Picnic gear", emoji: "🧺", category: "outdoors", kind: "own" },
  { title: "Tennis", emoji: "🎾", category: "sports", kind: "own" },
  { title: "Bikes", emoji: "🚲", category: "outdoors", kind: "own" },
  { title: "Camping gear", emoji: "⛺", category: "outdoors", kind: "own" },
  { title: "Hiking", emoji: "🥾", category: "outdoors", kind: "love" },
  { title: "Karaoke", emoji: "🎤", category: "games", kind: "love" },
  { title: "Bowling", emoji: "🎳", category: "games", kind: "love" },
  { title: "Climbing", emoji: "🧗", category: "sports", kind: "love" },
  { title: "Beach day", emoji: "🏖️", category: "outdoors", kind: "love" },
  { title: "Movie night", emoji: "🍿", category: "film", kind: "love" },
  { title: "Cook together", emoji: "🍳", category: "food", kind: "love" },
  { title: "Brunch", emoji: "🥞", category: "food", kind: "love" },
  { title: "Bar hopping", emoji: "🍻", category: "nightlife", kind: "love" },
  { title: "Live music", emoji: "🎸", category: "music", kind: "love" },
  { title: "Museums", emoji: "🏛️", category: "arts", kind: "love" },
  { title: "Trivia night", emoji: "❓", category: "games", kind: "love" },
  { title: "Escape room", emoji: "🔐", category: "games", kind: "love" },
  { title: "Comedy show", emoji: "🎭", category: "comedy", kind: "love" },
];
