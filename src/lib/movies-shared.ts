export type BayAreaTheater = {
  id: string;
  name: string;
  area: "San Francisco" | "East Bay" | "Peninsula" | "South Bay" | "North Bay";
  neighborhood: string;
  city: string;
  lat: number;
  lng: number;
  kind: "chain" | "indie" | "dine-in";
};

export const BAY_AREA_THEATERS: BayAreaTheater[] = [
  { id: "amc-metreon", name: "AMC Metreon 16", area: "San Francisco", neighborhood: "SoMa", city: "San Francisco", lat: 37.7844, lng: -122.4034, kind: "chain" },
  { id: "alamo-new-mission", name: "Alamo Drafthouse New Mission", area: "San Francisco", neighborhood: "Mission", city: "San Francisco", lat: 37.7563, lng: -122.4191, kind: "dine-in" },
  { id: "amc-kabuki", name: "AMC Kabuki 8", area: "San Francisco", neighborhood: "Japantown", city: "San Francisco", lat: 37.7849, lng: -122.4328, kind: "chain" },
  { id: "roxie", name: "Roxie Theater", area: "San Francisco", neighborhood: "Mission", city: "San Francisco", lat: 37.7647, lng: -122.4216, kind: "indie" },
  { id: "balboa", name: "Balboa Theatre", area: "San Francisco", neighborhood: "Outer Richmond", city: "San Francisco", lat: 37.7759, lng: -122.4979, kind: "indie" },
  { id: "vogue", name: "Vogue Theater", area: "San Francisco", neighborhood: "Presidio Heights", city: "San Francisco", lat: 37.7879, lng: -122.4465, kind: "indie" },
  { id: "presidio", name: "Presidio Theatre", area: "San Francisco", neighborhood: "Marina", city: "San Francisco", lat: 37.8005, lng: -122.4415, kind: "indie" },
  { id: "opera-plaza", name: "Landmark's Opera Plaza Cinema", area: "San Francisco", neighborhood: "Civic Center", city: "San Francisco", lat: 37.7811, lng: -122.4215, kind: "indie" },
  { id: "stonestown", name: "Regal Stonestown Galleria", area: "San Francisco", neighborhood: "Stonestown", city: "San Francisco", lat: 37.7282, lng: -122.4767, kind: "chain" },
  { id: "grand-lake", name: "Grand Lake Theatre", area: "East Bay", neighborhood: "Grand Lake", city: "Oakland", lat: 37.8114, lng: -122.2477, kind: "indie" },
  { id: "new-parkway", name: "The New Parkway Theater", area: "East Bay", neighborhood: "Uptown", city: "Oakland", lat: 37.8136, lng: -122.2665, kind: "dine-in" },
  { id: "amc-bay-street", name: "AMC Bay Street 16", area: "East Bay", neighborhood: "Bay Street", city: "Emeryville", lat: 37.8355, lng: -122.2923, kind: "chain" },
  { id: "rialto-elmwood", name: "Rialto Cinemas Elmwood", area: "East Bay", neighborhood: "Elmwood", city: "Berkeley", lat: 37.8577, lng: -122.2531, kind: "indie" },
  { id: "daly-city-20", name: "Cinemark Century Daly City 20", area: "Peninsula", neighborhood: "Daly City", city: "Daly City", lat: 37.6897, lng: -122.4726, kind: "chain" },
  { id: "san-mateo-12", name: "Cinemark Century San Mateo 12", area: "Peninsula", neighborhood: "Downtown", city: "San Mateo", lat: 37.5671, lng: -122.3211, kind: "chain" },
  { id: "redwood-20", name: "Cinemark Century Redwood Downtown 20", area: "Peninsula", neighborhood: "Downtown", city: "Redwood City", lat: 37.4864, lng: -122.2286, kind: "chain" },
  { id: "alamo-mountain-view", name: "Alamo Drafthouse Mountain View", area: "South Bay", neighborhood: "Mountain View", city: "Mountain View", lat: 37.4036, lng: -122.1112, kind: "dine-in" },
  { id: "century-mv-16", name: "Cinemark Century Cinema 16", area: "South Bay", neighborhood: "Shoreline", city: "Mountain View", lat: 37.4143, lng: -122.0804, kind: "chain" },
  { id: "amc-mercado", name: "AMC Mercado 20", area: "South Bay", neighborhood: "Santa Clara", city: "Santa Clara", lat: 37.3887, lng: -121.9839, kind: "chain" },
  { id: "rafael", name: "Smith Rafael Film Center", area: "North Bay", neighborhood: "Downtown", city: "San Rafael", lat: 37.9735, lng: -122.5278, kind: "indie" },
];

export function findBayAreaTheater(name: string): BayAreaTheater | null {
  const norm = name.trim().toLowerCase();
  if (!norm) return null;
  return (
    BAY_AREA_THEATERS.find((t) => t.name.toLowerCase() === norm || t.id === norm) ??
    BAY_AREA_THEATERS.find((t) => t.name.toLowerCase().includes(norm) || norm.includes(t.name.toLowerCase())) ??
    null
  );
}

export type MovieItem = {
  tmdbId: number;
  title: string;
  overview: string | null;
  posterUrl: string | null;
  releaseDate: string | null;
  year: number | null;
  rating: number | null;
  runtimeMin: number | null;
  url: string;
};

export type ShowtimeSlot = {
  movieTitle: string;
  theater: string;
  address: string | null;
  date: string;
  startTime: string; // HH:mm (24h)
  format: string | null;
};

/** Converts strings like "7:15pm", "11:30 AM", "19:45", "12:00p" to "HH:mm". */
export function parseShowtimeString(raw: string): string | null {
  const s = raw.trim().toLowerCase().replace(/\s+/g, "");
  const m = /^(\d{1,2}):(\d{2})(am|pm|a|p)?$/.exec(s);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2]);
  if (min < 0 || min > 59 || h < 0 || h > 23) return null;
  const meridiem = m[3];
  if (meridiem === "pm" || meridiem === "p") {
    if (h < 12) h += 12;
  } else if (meridiem === "am" || meridiem === "a") {
    if (h === 12) h = 0;
  }
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

/** Adds `runtimeMin` to "HH:mm", wrapping mod 24h ("HH:mm"). */
export function addMinutesToTime(startTime: string, runtimeMin: number): string {
  const [h, m] = startTime.split(":").map(Number);
  const total = (((h * 60 + m + runtimeMin) % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export type SerpShowingBlock = { time?: string[]; type?: string };
export type SerpShowtimeEntry = {
  day?: string;
  date?: string;
  theaters?: { name?: string; address?: string; showing?: SerpShowingBlock[] }[];
  movies?: { name?: string; showing?: SerpShowingBlock[] }[];
};

const MONTH_ABBR = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function matchesTargetDate(entry: SerpShowtimeEntry, targetDate: string, index: number): boolean {
  if (!entry.date && !entry.day) return index === 0;
  const [, mm, dd] = targetDate.split("-").map(Number);
  const monthName = MONTH_ABBR[(mm ?? 1) - 1]?.toLowerCase() ?? "";
  const dayNum = String(dd ?? "");
  const hay = `${entry.day ?? ""} ${entry.date ?? ""}`.toLowerCase();
  const re = new RegExp(`\\b${monthName}[a-z]*\\s+0?${dayNum}\\b`, "i");
  return re.test(hay);
}

export function parseSerpApiShowtimes(
  raw: { showtimes?: SerpShowtimeEntry[] },
  opts: { targetDate: string; fallbackMovie?: string; fallbackTheater?: string },
): ShowtimeSlot[] {
  const entries = raw.showtimes ?? [];
  if (!entries.length) return [];

  const matched = entries.filter((e, i) => matchesTargetDate(e, opts.targetDate, i));
  const hasExplicitDates = entries.some((e) => Boolean(e.date));
  const selected = matched.length ? matched : hasExplicitDates ? [] : [entries[0]];
  if (!selected.length) return [];
  const slots: ShowtimeSlot[] = [];
  const seen = new Set<string>();

  const pushShowing = (movieTitle: string, theater: string, address: string | null, showing: SerpShowingBlock[] | undefined) => {
    for (const block of showing ?? []) {
      const format = block.type?.trim() || null;
      for (const rawTime of block.time ?? []) {
        const startTime = parseShowtimeString(rawTime);
        if (!startTime) continue;
        const key = `${movieTitle.toLowerCase()}|${theater.toLowerCase()}|${startTime}|${format ?? ""}`;
        if (seen.has(key)) continue;
        seen.add(key);
        slots.push({ movieTitle, theater, address, date: opts.targetDate, startTime, format });
      }
    }
  };

  for (const entry of selected) {
    for (const t of entry.theaters ?? []) {
      const theaterName = t.name?.trim() || opts.fallbackTheater || "Theater";
      const movieTitle = opts.fallbackMovie || "Movie";
      pushShowing(movieTitle, theaterName, t.address?.trim() || null, t.showing);
    }
    for (const m of entry.movies ?? []) {
      const movieTitle = m.name?.trim() || opts.fallbackMovie || "Movie";
      const theaterName = opts.fallbackTheater || "Theater";
      pushShowing(movieTitle, theaterName, null, m.showing);
    }
  }

  return slots.sort((a, b) => a.startTime.localeCompare(b.startTime) || a.theater.localeCompare(b.theater));
}
