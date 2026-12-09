export type BayAreaTheater = {
  id: string;
  name: string;
  area: "San Francisco" | "East Bay" | "Peninsula" | "South Bay" | "North Bay";
  neighborhood: string;
  city: string;
  zip: string;
  lat: number;
  lng: number;
  kind: "chain" | "indie" | "dine-in";
};

export const DEFAULT_BAY_AREA_ZIP = "94102";

export const BAY_AREA_THEATERS: BayAreaTheater[] = [
  { id: "amc-metreon", name: "AMC Metreon 16", area: "San Francisco", neighborhood: "SoMa", city: "San Francisco", zip: "94103", lat: 37.7844, lng: -122.4034, kind: "chain" },
  { id: "alamo-new-mission", name: "Alamo Drafthouse New Mission", area: "San Francisco", neighborhood: "Mission", city: "San Francisco", zip: "94110", lat: 37.7563, lng: -122.4191, kind: "dine-in" },
  { id: "amc-kabuki", name: "AMC Kabuki 8", area: "San Francisco", neighborhood: "Japantown", city: "San Francisco", zip: "94115", lat: 37.7849, lng: -122.4328, kind: "chain" },
  { id: "roxie", name: "Roxie Theater", area: "San Francisco", neighborhood: "Mission", city: "San Francisco", zip: "94103", lat: 37.7647, lng: -122.4216, kind: "indie" },
  { id: "balboa", name: "Balboa Theatre", area: "San Francisco", neighborhood: "Outer Richmond", city: "San Francisco", zip: "94121", lat: 37.7759, lng: -122.4979, kind: "indie" },
  { id: "vogue", name: "Vogue Theater", area: "San Francisco", neighborhood: "Presidio Heights", city: "San Francisco", zip: "94115", lat: 37.7879, lng: -122.4465, kind: "indie" },
  { id: "presidio", name: "Presidio Theatre", area: "San Francisco", neighborhood: "Marina", city: "San Francisco", zip: "94123", lat: 37.8005, lng: -122.4415, kind: "indie" },
  { id: "opera-plaza", name: "Landmark's Opera Plaza Cinema", area: "San Francisco", neighborhood: "Civic Center", city: "San Francisco", zip: "94102", lat: 37.7811, lng: -122.4215, kind: "indie" },
  { id: "stonestown", name: "Regal Stonestown Galleria", area: "San Francisco", neighborhood: "Stonestown", city: "San Francisco", zip: "94132", lat: 37.7282, lng: -122.4767, kind: "chain" },
  { id: "grand-lake", name: "Grand Lake Theatre", area: "East Bay", neighborhood: "Grand Lake", city: "Oakland", zip: "94610", lat: 37.8114, lng: -122.2477, kind: "indie" },
  { id: "new-parkway", name: "The New Parkway Theater", area: "East Bay", neighborhood: "Uptown", city: "Oakland", zip: "94612", lat: 37.8136, lng: -122.2665, kind: "dine-in" },
  { id: "amc-bay-street", name: "AMC Bay Street 16", area: "East Bay", neighborhood: "Bay Street", city: "Emeryville", zip: "94608", lat: 37.8355, lng: -122.2923, kind: "chain" },
  { id: "rialto-elmwood", name: "Rialto Cinemas Elmwood", area: "East Bay", neighborhood: "Elmwood", city: "Berkeley", zip: "94705", lat: 37.8577, lng: -122.2531, kind: "indie" },
  { id: "daly-city-20", name: "Cinemark Century Daly City 20", area: "Peninsula", neighborhood: "Daly City", city: "Daly City", zip: "94014", lat: 37.6897, lng: -122.4726, kind: "chain" },
  { id: "san-mateo-12", name: "Cinemark Century San Mateo 12", area: "Peninsula", neighborhood: "Downtown", city: "San Mateo", zip: "94401", lat: 37.5671, lng: -122.3211, kind: "chain" },
  { id: "redwood-20", name: "Cinemark Century Redwood Downtown 20", area: "Peninsula", neighborhood: "Downtown", city: "Redwood City", zip: "94063", lat: 37.4864, lng: -122.2286, kind: "chain" },
  { id: "alamo-mountain-view", name: "Alamo Drafthouse Mountain View", area: "South Bay", neighborhood: "Mountain View", city: "Mountain View", zip: "94041", lat: 37.4036, lng: -122.1112, kind: "dine-in" },
  { id: "century-mv-16", name: "Cinemark Century Cinema 16", area: "South Bay", neighborhood: "Shoreline", city: "Mountain View", zip: "94043", lat: 37.4143, lng: -122.0804, kind: "chain" },
  { id: "amc-mercado", name: "AMC Mercado 20", area: "South Bay", neighborhood: "Santa Clara", city: "Santa Clara", zip: "95054", lat: 37.3887, lng: -121.9839, kind: "chain" },
  { id: "rafael", name: "Smith Rafael Film Center", area: "North Bay", neighborhood: "Downtown", city: "San Rafael", zip: "94901", lat: 37.9735, lng: -122.5278, kind: "indie" },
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

/** Resolves a 5-digit ZIP code from a theater name (or falls back to San Francisco 94102). */
export function resolveTheaterZip(theater?: string | null): string {
  const raw = theater?.trim() ?? "";
  if (/^\d{5}$/.test(raw)) return raw;
  const matched = raw ? findBayAreaTheater(raw) : null;
  return matched?.zip ?? DEFAULT_BAY_AREA_ZIP;
}

const MONTH_ABBR = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function formatShortIsoDate(iso?: string | null): string | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [, mm, dd] = iso.split("-").map(Number);
  const month = MONTH_ABBR[(mm ?? 1) - 1];
  if (!month || !dd) return null;
  return `${month} ${dd}`;
}

/** Builds a Google Search URL for showtimes on a specific hangout day and theater/area. */
export function googleShowtimesUrl(opts: { movie?: string | null; theater?: string | null; date?: string | null }): string {
  const movie = opts.movie?.trim() || "";
  const theater = opts.theater?.trim() || "";
  const dateLabel = formatShortIsoDate(opts.date);
  const parts = [
    movie || null,
    theater || "San Francisco Bay Area",
    dateLabel,
    movie ? "showtimes" : "movie showtimes",
  ].filter((x): x is string => Boolean(x));
  return `https://www.google.com/search?q=${encodeURIComponent(parts.join(" "))}`;
}

/** Builds a Fandango ZIP-code showtimes URL (e.g. https://www.fandango.com/94103_movietimes). */
export function fandangoShowtimesUrl(opts: { theater?: string | null } = {}): string {
  const zip = resolveTheaterZip(opts.theater);
  return `https://www.fandango.com/${zip}_movietimes`;
}
