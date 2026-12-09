import * as cheerio from "cheerio";
import { findBayAreaTheater } from "@/lib/movies-shared";
import type { UnfurlResult } from "@/lib/types";
import { todayLA } from "@/lib/time";
import { cleanText, extractJsonLdEvents } from "@/lib/scrapers/util";

const PREVIEW_UA = "KickitLinkPreview/1.0 (+https://kickit-one.vercel.app)";
const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const GENERIC_TITLES = new Set([
  "instagram",
  "tiktok",
  "facebook",
  "x",
  "twitter",
  "youtube",
  "google maps",
  "google",
  "log in",
  "login",
  "sign in",
  "sign up",
  "just a moment...",
  "attention required! | cloudflare",
  "access denied",
  "page not found",
]);

const GENERIC_DESCS = [
  /^find local businesses, view maps and get driving directions in google maps\.?$/i,
];

const SMALL_WORDS = new Set(["a", "an", "and", "as", "at", "but", "by", "for", "from", "in", "into", "of", "on", "or", "the", "to", "with"]);

/** Blocks obvious SSRF targets (localhost, private ranges, metadata endpoints). */
export function isSafePublicUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (!["http:", "https:"].includes(u.protocol)) return false;
  const host = u.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) return false;
  if (/^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) return false;
  if (host.includes(":") || host === "[::1]") return false; // raw IPv6
  return true;
}

function isUselessTitle(title: string | null | undefined, siteName?: string | null): boolean {
  if (!title) return true;
  const t = title.trim().toLowerCase();
  if (!t || t.length < 2) return true;
  if (GENERIC_TITLES.has(t)) return true;
  if (siteName && t === siteName.trim().toLowerCase()) return true;
  if (/cloudflare|access denied|robot or human|captcha/i.test(t)) return true;
  return false;
}

function isUselessImage(url: string | null | undefined): boolean {
  if (!url) return true;
  return /maps\.google(?:apis)?\.com\/maps\/api\/staticmap/i.test(url);
}

function isUselessDescription(desc: string | null | undefined): boolean {
  if (!desc) return true;
  const d = desc.trim();
  if (!d) return true;
  return GENERIC_DESCS.some((re) => re.test(d));
}

function slugToTitle(slug: string): string {
  const words = slug
    .replace(/[-_+]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
  return words
    .map((w, i) => {
      const low = w.toLowerCase();
      if (i > 0 && SMALL_WORDS.has(low)) return low;
      if (/^(imax|3d|4dx|rpx|dolby|vip)$/i.test(w)) return w.toUpperCase();
      return low.charAt(0).toUpperCase() + low.slice(1);
    })
    .join(" ");
}

function parseQueryDate(raw: string | null): string | null {
  if (!raw) return null;
  const s = raw.trim();
  // YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  // MM-DD-YYYY or MM/DD/YYYY
  const mdy = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(s);
  if (mdy) {
    const mm = Number(mdy[1]);
    const dd = Number(mdy[2]);
    if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
      return `${mdy[3]}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
    }
  }
  return null;
}

export type UrlHints = {
  title: string | null;
  location: string | null;
  date: string | null;
  startTime: string | null;
  siteName: string | null;
  lat: number | null;
  lng: number | null;
  kind: "google_maps" | "movie" | null;
};

function parseFandangoSdate(raw: string | null): { date: string | null; startTime: string | null } {
  if (!raw) return { date: null, startTime: null };
  const s = raw.trim().replace(/\+/g, " ");
  const m = /^(\d{4}-\d{2}-\d{2})(?:[T\s](\d{1,2}):(\d{2}))?/.exec(s);
  if (!m) return { date: parseQueryDate(s), startTime: null };
  const date = m[1];
  const startTime = m[2] && m[3] ? `${m[2].padStart(2, "0")}:${m[3]}` : null;
  return { date, startTime };
}

/**
 * Extracts structured details directly from well-known URL formats (Google Maps place URLs,
 * Regal / AMC / Cinemark / Alamo Drafthouse / Fandango / Roxie / Letterboxd movie links).
 * Works even when a site blocks bots or returns a JS-only shell.
 */
export function extractDetailsFromUrl(rawUrl: string): UrlHints {
  const empty: UrlHints = {
    title: null,
    location: null,
    date: null,
    startTime: null,
    siteName: null,
    lat: null,
    lng: null,
    kind: null,
  };
  let u: URL;
  try {
    u = new URL(rawUrl);
  } catch {
    return empty;
  }
  const host = u.hostname.toLowerCase();
  const path = u.pathname;

  // 1. Google Maps canonical URLs: /maps/place/Pineapple+King+Bakery+-+San+Francisco/@37.76,-122.47,...
  if (/(?:^|\.)google\.[a-z.]+$/i.test(host) && path.startsWith("/maps")) {
    let rawPlace: string | null = null;
    const placeMatch = /\/maps\/place\/([^/]+)/.exec(path);
    if (placeMatch) {
      rawPlace = decodeURIComponent(placeMatch[1].replace(/\+/g, " ")).trim();
    } else {
      const q = u.searchParams.get("q") ?? u.searchParams.get("query");
      if (q && !/^-?\d+\.\d+,\s*-?\d+\.\d+$/.test(q.trim())) {
        rawPlace = q.trim();
      }
    }

    // Prefer exact pin coords (!3dLAT!4dLNG) over viewport center (@LAT,LNG).
    let lat: number | null = null;
    let lng: number | null = null;
    const pinCoords = /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/.exec(rawUrl);
    const atCoords = /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(rawUrl);
    const cm = pinCoords ?? atCoords;
    if (cm) {
      lat = Number.parseFloat(cm[1]);
      lng = Number.parseFloat(cm[2]);
    }

    // If place name ends with " - San Francisco" or ", San Francisco, CA", split out location nicely.
    let title = rawPlace;
    let location: string | null = null;
    if (rawPlace) {
      const dashCity = /^(.+?)\s+-\s+(San Francisco|Oakland|Berkeley|San Jose|Palo Alto|Mountain View|Daly City|Emeryville|Alameda|Marin|San Mateo|Redwood City|Sunnyvale|Santa Clara|Sausalito)$/i.exec(
        rawPlace,
      );
      if (dashCity) {
        title = dashCity[1].trim();
        location = dashCity[2].trim();
      } else if (rawPlace.includes(",")) {
        const [first, ...rest] = rawPlace.split(",").map((s) => s.trim());
        if (first && rest.length) {
          title = first;
          location = rest.join(", ");
        }
      }
    }

    return {
      title: title || null,
      location,
      date: null,
      startTime: null,
      siteName: "Google Maps",
      lat,
      lng,
      kind: "google_maps",
    };
  }

  // 2. Movie theater & film URLs
  const queryDate =
    parseQueryDate(u.searchParams.get("date")) ??
    parseQueryDate(u.searchParams.get("showdate")) ??
    parseQueryDate(u.searchParams.get("d"));

  // Regal: /movies/the-hunger-games-sunrise-on-the-reaping-ho00022465?date=12-06-2026
  if (/(?:^|\.)regmovies\.com$/i.test(host)) {
    const m = /\/movies\/([^/]+)/i.exec(path);
    const slug = m ? m[1].replace(/-ho\d+$/i, "") : null;
    return {
      title: slug ? slugToTitle(slug) : null,
      location: "Regal Cinemas",
      date: queryDate,
      startTime: null,
      siteName: "Regal",
      lat: null,
      lng: null,
      kind: "movie",
    };
  }

  // AMC: /movies/the-hunger-games-74521 or /movie-theatres/.../showtimes/all/2026-12-06/...
  if (/(?:^|\.)amctheatres\.com$/i.test(host)) {
    const m = /\/movies\/([^/]+)/i.exec(path);
    const slug = m ? m[1].replace(/-\d{4,}$/, "") : null;
    const pathDate = /\/(\d{4}-\d{2}-\d{2})(?:\/|$)/.exec(path)?.[1] ?? null;
    const theaterSlug = /\/movie-theatres\/[^/]+\/([^/]+)/i.exec(path)?.[1];
    const theaterTitle = theaterSlug ? slugToTitle(theaterSlug) : null;
    return {
      title: slug ? slugToTitle(slug) : null,
      location: (theaterTitle ? findBayAreaTheater(theaterTitle)?.name ?? theaterTitle : null) ?? "AMC Theatres",
      date: queryDate ?? pathDate,
      startTime: null,
      siteName: "AMC Theatres",
      lat: null,
      lng: null,
      kind: "movie",
    };
  }

  // Cinemark: /movies/some-movie-title
  if (/(?:^|\.)cinemark\.com$/i.test(host)) {
    const m = /\/movies\/([^/]+)/i.exec(path);
    const slug = m ? m[1].replace(/-\d{4,}$/, "") : null;
    return {
      title: slug ? slugToTitle(slug) : null,
      location: "Cinemark",
      date: queryDate,
      startTime: null,
      siteName: "Cinemark",
      lat: null,
      lng: null,
      kind: "movie",
    };
  }

  // Alamo Drafthouse: /sf/show/some-movie-title
  if (/(?:^|\.)drafthouse\.com$/i.test(host)) {
    const m = /\/show\/([^/]+)/i.exec(path);
    const slug = m ? m[1] : null;
    const isSf = /^\/sf\b/i.test(path);
    return {
      title: slug ? slugToTitle(slug) : null,
      location: isSf ? "Alamo Drafthouse New Mission" : "Alamo Drafthouse",
      date: queryDate,
      startTime: null,
      siteName: "Alamo Drafthouse",
      lat: null,
      lng: null,
      kind: "movie",
    };
  }

  // Roxie Theater (SF indie): /film/some-movie-title/
  if (/(?:^|\.)roxie\.com$/i.test(host)) {
    const m = /\/film\/([^/]+)/i.exec(path);
    return {
      title: m ? slugToTitle(m[1]) : null,
      location: "Roxie Theater",
      date: queryDate,
      startTime: null,
      siteName: "Roxie Theater",
      lat: null,
      lng: null,
      kind: "movie",
    };
  }

  // Fandango: movie pages (/dune-part-two-2024-230720/movie-overview), theater pages
  // (/amc-metreon-16-aaecw/theater-page), or ticket links (?sdate=2026-12-12+19:30)
  if (/(?:^|\.)fandango\.com$/i.test(host)) {
    const sdate = parseFandangoSdate(u.searchParams.get("sdate"));
    const movieMatch = /^\/([^/]+)\/(?:movie-overview|movie-times)/i.exec(path);
    const movieSlug = movieMatch ? movieMatch[1].replace(/-\d{5,}$/, "").replace(/-(?:19|20)\d{2}$/, "") : null;
    const theaterMatch = /^\/([^/]+)\/theater-page/i.exec(path);
    const rawTheater = theaterMatch ? slugToTitle(theaterMatch[1].replace(/-[a-z]{5}$/i, "")) : null;
    const matchedTheater = rawTheater ? findBayAreaTheater(rawTheater)?.name ?? rawTheater : null;
    return {
      title: movieSlug ? slugToTitle(movieSlug) : null,
      location: matchedTheater,
      date: sdate.date ?? queryDate,
      startTime: sdate.startTime,
      siteName: "Fandango",
      lat: null,
      lng: null,
      kind: "movie",
    };
  }

  // Letterboxd: /film/anora/
  if (/(?:^|\.)letterboxd\.com$/i.test(host)) {
    const m = /\/film\/([^/]+)/i.exec(path);
    return {
      title: m ? slugToTitle(m[1]) : null,
      location: null,
      date: null,
      startTime: null,
      siteName: "Letterboxd",
      lat: null,
      lng: null,
      kind: "movie",
    };
  }

  return empty;
}

const MONTHS: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

const pad = (n: number) => String(n).padStart(2, "0");

function resolveMonthDay(month: number, day: number, explicitYear: number | null, refDate: string): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  if (explicitYear) {
    const y = explicitYear < 100 ? 2000 + explicitYear : explicitYear;
    return `${y}-${pad(month)}-${pad(day)}`;
  }
  const [refY, refM] = refDate.split("-").map(Number);
  let y = refY;
  if (refM >= 11 && month <= 2) y = refY + 1;
  return `${y}-${pad(month)}-${pad(day)}`;
}

function to24h(h: number, min: number, meridiem: "a" | "p"): string | null {
  if (h < 1 || h > 12 || min < 0 || min > 59) return null;
  let hh = h % 12;
  if (meridiem === "p") hh += 12;
  return `${pad(hh)}:${pad(min)}`;
}

/** Extracts likely date, time range, location, and price from free-form event/Instagram captions. */
export function extractDetailsFromText(
  text: string,
  refDate = todayLA(),
): Pick<UnfurlResult, "date" | "startTime" | "endTime" | "location" | "priceText" | "isFree"> {
  const out: Pick<UnfurlResult, "date" | "startTime" | "endTime" | "location" | "priceText" | "isFree"> = {
    date: null,
    startTime: null,
    endTime: null,
    location: null,
    priceText: null,
    isFree: null,
  };
  if (!text) return out;

  const monthNameMatch = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(\d{2,4}))?\b/i.exec(
    text,
  );
  const slashMatch = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(text);
  const candidates: { idx: number; date: string }[] = [];
  if (monthNameMatch) {
    const d = resolveMonthDay(
      MONTHS[monthNameMatch[1].toLowerCase()],
      Number(monthNameMatch[2]),
      monthNameMatch[3] ? Number(monthNameMatch[3]) : null,
      refDate,
    );
    if (d) candidates.push({ idx: monthNameMatch.index, date: d });
  }
  if (slashMatch) {
    const d = resolveMonthDay(
      Number(slashMatch[1]),
      Number(slashMatch[2]),
      slashMatch[3] ? Number(slashMatch[3]) : null,
      refDate,
    );
    if (d) candidates.push({ idx: slashMatch.index, date: d });
  }
  candidates.sort((a, b) => a.idx - b.idx);
  if (candidates[0]) out.date = candidates[0].date;

  const rangeRe =
    /\b(\d{1,2})(?::(\d{2}))?\s*([ap])?\.?m?\.?\s*(?:[-–—]|to)\s*(\d{1,2})(?::(\d{2}))?\s*([ap])\.?\s*m\.?\b/i;
  const rm = rangeRe.exec(text);
  if (rm) {
    const h1 = Number(rm[1]);
    const m1 = Number(rm[2] ?? 0);
    const h2 = Number(rm[4]);
    const m2 = Number(rm[5] ?? 0);
    const endMer = rm[6].toLowerCase() as "a" | "p";
    let startMer: "a" | "p";
    if (rm[3]) {
      startMer = rm[3].toLowerCase() as "a" | "p";
    } else if (endMer === "p") {
      startMer = h1 < 12 && h1 > h2 ? "a" : "p";
    } else {
      startMer = "a";
    }
    out.startTime = to24h(h1, m1, startMer);
    out.endTime = to24h(h2, m2, endMer);
  } else {
    const single = /\b(\d{1,2})(?::(\d{2}))?\s*([ap])\.?\s*m\.?\b/i.exec(text);
    if (single) {
      out.startTime = to24h(Number(single[1]), Number(single[2] ?? 0), single[3].toLowerCase() as "a" | "p");
    }
  }

  const pinLoc = /📍\s*([^\n|•!]{2,90})/.exec(text);
  const labelLoc = /\b(?:location|where|venue)\s*[:\-]\s*([^\n|•!]{2,90})/i.exec(text);
  const hostedAt = /\b(?:hosted\s+at|happening\s+at|located\s+at|join\s+us\s+at|at)\s+(@[a-z0-9._]{2,40})\b/i.exec(text);
  const streetAddr = /\b(\d{1,5}\s+[A-Z][a-zA-Z0-9.'-]+(?:\s+[A-Z][a-zA-Z0-9.'-]+){0,3}\s+(?:St|Street|Ave|Avenue|Blvd|Boulevard|Rd|Road|Dr|Drive|Way|Ln|Lane|Pl|Place)\b[^\n,.!]{0,40})/.exec(
    text,
  );
  const rawLoc = (pinLoc?.[1] ?? labelLoc?.[1])?.split(/\.\s+/)[0] ?? hostedAt?.[1] ?? streetAddr?.[1] ?? null;
  if (rawLoc) out.location = rawLoc.replace(/[.,!;\s]+$/, "").trim().slice(0, 140);

  const priceRange = /\$\s*(\d+(?:\.\d{2})?)\s*[-–—]\s*\$?\s*(\d+(?:\.\d{2})?)/.exec(text);
  const priceSingle = /\$\s*(\d+(?:\.\d{2})?)/.exec(text);
  if (priceRange) {
    out.priceText = `$${priceRange[1]}–$${priceRange[2]}`;
    out.isFree = false;
  } else if (priceSingle) {
    out.priceText = `$${priceSingle[1]}`;
    out.isFree = Number(priceSingle[1]) === 0;
  } else if (/\b(?:free\s+(?:entry|admission|event|rsvp|tickets?)|no\s+cover)\b/i.test(text)) {
    out.isFree = true;
    out.priceText = "Free";
  }

  return out;
}

/** Extracts Restaurant / FoodEstablishment / LocalBusiness / Movie JSON-LD from websites. */
function extractJsonLdPlaceOrMovie(html: string): Partial<UnfurlResult> | null {
  const $ = cheerio.load(html);
  const PLACE_TYPES = new Set([
    "Restaurant",
    "FoodEstablishment",
    "Bakery",
    "CafeOrCoffeeShop",
    "BarOrPub",
    "FastFoodRestaurant",
    "IceCreamShop",
    "LocalBusiness",
    "Movie",
    "ScreeningEvent",
  ]);

  const walk = (node: unknown): Record<string, unknown>[] => {
    if (!node || typeof node !== "object") return [];
    if (Array.isArray(node)) return node.flatMap(walk);
    const obj = node as Record<string, unknown>;
    const types = Array.isArray(obj["@type"]) ? obj["@type"] : obj["@type"] ? [obj["@type"]] : [];
    const hits = types.some((t) => typeof t === "string" && PLACE_TYPES.has(t)) ? [obj] : [];
    const graph = Array.isArray(obj["@graph"]) ? obj["@graph"].flatMap(walk) : [];
    return [...hits, ...graph];
  };

  for (const el of $('script[type="application/ld+json"]').toArray()) {
    const raw = $(el).text().trim();
    if (!raw) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      continue;
    }
    const items = walk(parsed);
    const item = items[0];
    if (!item) continue;

    const name = typeof item.name === "string" ? cleanText(item.name, 140) : null;
    const desc = typeof item.description === "string" ? cleanText(item.description, 600) : null;
    const priceRange = typeof item.priceRange === "string" ? cleanText(item.priceRange, 40) : null;
    const cuisine = Array.isArray(item.servesCuisine)
      ? item.servesCuisine.filter((c): c is string => typeof c === "string").join(", ")
      : typeof item.servesCuisine === "string"
        ? item.servesCuisine
        : null;

    let imageUrl: string | null = null;
    if (typeof item.image === "string") imageUrl = item.image;
    else if (Array.isArray(item.image) && typeof item.image[0] === "string") imageUrl = item.image[0];
    else if (item.image && typeof item.image === "object" && typeof (item.image as Record<string, unknown>).url === "string") {
      imageUrl = (item.image as Record<string, unknown>).url as string;
    }

    let location: string | null = null;
    const addr = item.address;
    if (typeof addr === "string") {
      location = cleanText(addr, 180);
    } else if (addr && typeof addr === "object") {
      const a = addr as Record<string, unknown>;
      const bits = [a.streetAddress, a.addressLocality, a.addressRegion].filter(
        (x): x is string => typeof x === "string" && Boolean(x.trim()),
      );
      if (bits.length) location = cleanText(bits.join(", "), 180);
    } else if (item.location && typeof item.location === "object") {
      const loc = item.location as Record<string, unknown>;
      if (typeof loc.name === "string") location = cleanText(loc.name, 180);
    }

    const combinedDesc = [cuisine ? `Cuisine: ${cuisine}` : null, desc].filter(Boolean).join(" · ") || null;
    return {
      title: name,
      description: combinedDesc,
      imageUrl,
      location,
      priceText: priceRange,
    };
  }
  return null;
}

/** Tidies Instagram OpenGraph caption wrappers and extracts a crisp title + full caption. */
function parseInstagramMeta(rawTitle: string | null, rawDesc: string | null): { title: string | null; caption: string | null } {
  let caption: string | null = null;
  if (rawDesc) {
    const m = /^\d[\d,.KMkm]*\s+likes?,\s+\d[\d,.KMkm]*\s+comments?\s*-\s*[^:]+:\s*"([\s\S]+?)"\.?\s*$/i.exec(rawDesc.trim());
    caption = (m ? m[1] : rawDesc).trim();
  }
  if (!caption && rawTitle) {
    const m = /on Instagram:\s*"([\s\S]+?)"?\s*$/i.exec(rawTitle.trim());
    if (m) caption = m[1].replace(/"$/, "").trim();
  }
  if (!caption) return { title: null, caption: null };

  const firstLine = caption
    .split(/\r?\n/)[0]
    .replace(/#\w+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const firstSentence = /^(.{10,120}?[.!?])(?:\s|$)/.exec(firstLine)?.[1] ?? firstLine;
  const title = cleanText(firstSentence.normalize("NFKD"), 110);
  const cleanCaption = cleanText(caption, 900);
  return { title, caption: cleanCaption };
}

export function parseUnfurlHtml(html: string, url: string, refDate = todayLA()): UnfurlResult {
  const urlHints = extractDetailsFromUrl(url);
  const result: UnfurlResult = {
    url,
    title: null,
    description: null,
    imageUrl: null,
    location: null,
    date: null,
    startTime: null,
    endTime: null,
    priceText: null,
    isFree: null,
    siteName: urlHints.siteName,
  };

  const $ = cheerio.load(html);
  const meta = (name: string) =>
    $(`meta[property="${name}"]`).attr("content") ?? $(`meta[name="${name}"]`).attr("content") ?? null;

  const ogTitle = meta("og:title");
  const ogDesc = meta("og:description") ?? meta("description") ?? meta("twitter:description");
  result.siteName = meta("og:site_name") ?? result.siteName;
  const rawImage = meta("og:image") ?? meta("twitter:image");
  result.imageUrl = isUselessImage(rawImage) ? null : rawImage;

  const isInstagram = /(?:^|\.)instagram\.com$/i.test(new URL(url).hostname) || result.siteName === "Instagram";
  let rawCaptionForExtraction: string | null = null;

  if (isInstagram) {
    const ig = parseInstagramMeta(ogTitle, ogDesc);
    result.title = ig.title;
    result.description = ig.caption;
    rawCaptionForExtraction = ig.caption ?? ogDesc ?? ogTitle;
  } else {
    const rawTitle = cleanText(ogTitle ?? meta("twitter:title") ?? $("title").first().text(), 140);
    result.title = isUselessTitle(rawTitle, result.siteName) ? null : rawTitle;
    const cleanedDesc = cleanText(ogDesc, 600);
    result.description = isUselessDescription(cleanedDesc) ? null : cleanedDesc;
    rawCaptionForExtraction = [result.title, result.description].filter(Boolean).join("\n");
  }

  const ev = extractJsonLdEvents(html, url)[0];
  if (ev) {
    result.title = ev.name ?? result.title;
    result.description = ev.description ?? result.description;
    result.imageUrl = ev.image ?? result.imageUrl;
    result.location = [ev.venue, ev.address].filter(Boolean).join(", ") || null;
    result.date = ev.start?.date ?? null;
    result.startTime = ev.start?.time ?? null;
    result.endTime = ev.end?.date === ev.start?.date ? (ev.end?.time ?? null) : null;
    if (ev.isFree) {
      result.isFree = true;
      result.priceText = "Free";
    } else if (ev.priceMin != null) {
      result.priceText = ev.priceMax && ev.priceMax > ev.priceMin ? `$${ev.priceMin}–$${ev.priceMax}` : `$${ev.priceMin}`;
    }
  } else {
    const placeOrMovie = extractJsonLdPlaceOrMovie(html);
    if (placeOrMovie) {
      result.title = placeOrMovie.title ?? result.title;
      result.description = placeOrMovie.description ?? result.description;
      result.imageUrl = placeOrMovie.imageUrl ?? result.imageUrl;
      result.location = placeOrMovie.location ?? result.location;
      result.priceText = placeOrMovie.priceText ?? result.priceText;
    }
  }

  // Merge URL hints (critical for Google Maps place URLs & movie ticketing URLs).
  result.title ??= urlHints.title;
  result.location ??= urlHints.location;
  result.date ??= urlHints.date;
  result.startTime ??= urlHints.startTime;

  if (rawCaptionForExtraction) {
    const guessed = extractDetailsFromText(rawCaptionForExtraction, refDate);
    result.date ??= guessed.date;
    result.startTime ??= guessed.startTime;
    result.endTime ??= guessed.endTime;
    result.location ??= guessed.location;
    result.priceText ??= guessed.priceText;
    result.isFree ??= guessed.isFree;
  }

  if (isUselessTitle(result.title, result.siteName)) result.title = urlHints.title;
  return result;
}

async function fetchPage(url: string, userAgent: string): Promise<{ ok: boolean; status: number; finalUrl: string; html: string }> {
  const res = await fetch(url, {
    redirect: "follow",
    headers: {
      "User-Agent": userAgent,
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.9",
    },
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  const finalUrl = res.url && isSafePublicUrl(res.url) ? res.url : url;
  const html = await res.text().catch(() => "");
  return { ok: res.ok, status: res.status, finalUrl, html };
}

/** Optional enrichment using configured TMDB / Google Places APIs when available. */
async function enrichFromHints(result: UnfurlResult, hints: UrlHints): Promise<UnfurlResult> {
  if (hints.kind === "google_maps" && hints.title) {
    try {
      const { isGooglePlacesEnabled, lookupPlaceByNameAndCoords } = await import("@/lib/restaurants");
      if (isGooglePlacesEnabled()) {
        const top = await lookupPlaceByNameAndCoords({
          name: hints.title,
          lat: hints.lat,
          lng: hints.lng,
        });
        if (top) {
          result.title = top.name;
          result.location = top.address || top.neighborhood || result.location;
          result.priceText = top.priceTier ?? result.priceText;
          const descBits = [
            top.cuisine,
            top.rating != null ? `★ ${top.rating}${top.reviewCount ? ` (${top.reviewCount.toLocaleString()})` : ""}` : null,
            top.summary,
          ].filter(Boolean);
          if (descBits.length) result.description = descBits.join(" · ");
        }
      }
    } catch {
      // Enrichment is best-effort; URL details remain intact.
    }
  } else if (hints.kind === "movie" && hints.title) {
    try {
      const { isTmdbEnabled, searchTmdbMovies } = await import("@/lib/movies");
      if (isTmdbEnabled()) {
        const res = await searchTmdbMovies(hints.title);
        const top = res.movies[0];
        if (top) {
          result.title = top.title;
          result.imageUrl ??= top.posterUrl;
          result.runtimeMin = top.runtimeMin ?? result.runtimeMin ?? null;
          result.tmdbId = top.tmdbId;
          result.rating = top.rating;
          result.year = top.year;
          const bits = [top.year ? String(top.year) : null, top.runtimeMin ? `${top.runtimeMin} min` : null, top.rating ? `★ ${top.rating}` : null]
            .filter(Boolean)
            .join(" · ");
          result.description ??= top.overview ? `${bits ? `${bits} — ` : ""}${top.overview}`.slice(0, 400) : bits || null;
        }
      }
    } catch {
      // Best-effort only.
    }
  }
  return result;
}

/**
 * Reads OpenGraph + JSON-LD + URL structure (Google Maps, Regal/AMC/Cinemark/Alamo,
 * Instagram, Eventbrite, Partiful, restaurant websites) to prefill an option.
 */
export async function unfurl(url: string): Promise<UnfurlResult & { note?: string }> {
  let finalUrl = url;
  let blocked = false;
  let best: UnfurlResult | null = null;

  // 1. Identify honestly as a link previewer first (Instagram serves full OG tags to previewers,
  //    and maps.app.goo.gl resolves straight to the canonical Google Maps place URL).
  try {
    const first = await fetchPage(url, PREVIEW_UA);
    finalUrl = first.finalUrl;
    if (first.ok) {
      const parsed = parseUnfurlHtml(first.html, finalUrl);
      if (parsed.title || parsed.description || parsed.imageUrl) {
        best = parsed;
      }
    } else if (first.status === 403 || first.status === 429) {
      blocked = true;
    }
  } catch {
    // Fall through to standard UA / URL hint extraction.
  }

  // 2. If preview UA got an empty shell (not a 403/429 block), try standard UA once.
  if (!best && !blocked) {
    try {
      const second = await fetchPage(finalUrl, BROWSER_UA);
      finalUrl = second.finalUrl;
      if (second.ok) {
        const parsed = parseUnfurlHtml(second.html, finalUrl);
        if (parsed.title || parsed.description || parsed.imageUrl) {
          best = parsed;
        }
      } else if (second.status === 403 || second.status === 429) {
        blocked = true;
      }
    } catch {
      // Fall through to URL hints.
    }
  }

  const hints = extractDetailsFromUrl(finalUrl);
  if (!best) {
    best = {
      url,
      title: hints.title,
      description: null,
      imageUrl: null,
      location: hints.location,
      date: hints.date,
      startTime: hints.startTime,
      endTime: null,
      priceText: null,
      isFree: null,
      siteName: hints.siteName,
    };
  } else {
    // Preserve the user's pasted URL (e.g. short link) while keeping canonical extracted metadata.
    best.url = url;
  }

  best = await enrichFromHints(best, hints);

  if (blocked && (best.title || best.date || best.location)) {
    return {
      ...best,
      note: "This site blocks full page previews, so we pulled the movie & date from the link. Fill in any missing details below.",
    };
  }
  if (!best.title && !best.description && !best.imageUrl && !best.location && !best.date) {
    throw new Error("Couldn't read that page");
  }
  return best;
}
