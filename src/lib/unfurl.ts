import * as cheerio from "cheerio";
import type { UnfurlResult } from "@/lib/types";
import { todayLA } from "@/lib/time";
import { cleanText, extractJsonLdEvents, fetchText } from "@/lib/scrapers/util";

const PREVIEW_UA = "KickitLinkPreview/1.0 (+https://kickit-one.vercel.app)";

const GENERIC_TITLES = new Set([
  "instagram",
  "tiktok",
  "facebook",
  "x",
  "twitter",
  "youtube",
  "log in",
  "login",
  "sign in",
  "sign up",
  "just a moment...",
  "access denied",
  "page not found",
]);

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
  return false;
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
  // If we're in Dec and the post says Jan, roll to next year; if we're in Jan and it says Dec, stay/roll sensibly.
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

  // 1. Date: "December 6", "Dec 6th", "Sunday, 12/6", "12/6/26"
  const monthNameMatch = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(\d{2,4}))?\b/i.exec(
    text,
  );
  const slashMatch = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(text);
  // Pick whichever date appears earlier in the caption (often the event date comes before an RSVP date).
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

  // 2. Time range: "12-3pm", "12pm-3pm", "3–4:30pm", "6:00 - 9:00 p.m.", "from 7pm to 10pm"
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
      // "10-2pm" -> 10am to 2pm; "12-3pm" -> 12pm to 3pm; "3-6pm" -> 3pm to 6pm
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

  // 3. Location: pin emoji, explicit label, "hosted at @handle", or street address.
  const pinLoc = /📍\s*([^\n|•!]{2,90})/.exec(text);
  const labelLoc = /\b(?:location|where|venue)\s*[:\-]\s*([^\n|•!]{2,90})/i.exec(text);
  const hostedAt = /\b(?:hosted\s+at|happening\s+at|located\s+at|join\s+us\s+at|at)\s+(@[a-z0-9._]{2,40})\b/i.exec(text);
  const streetAddr = /\b(\d{1,5}\s+[A-Z][a-zA-Z0-9.'-]+(?:\s+[A-Z][a-zA-Z0-9.'-]+){0,3}\s+(?:St|Street|Ave|Avenue|Blvd|Boulevard|Rd|Road|Dr|Drive|Way|Ln|Lane|Pl|Place)\b[^\n,.!]{0,40})/.exec(
    text,
  );
  const rawLoc = (pinLoc?.[1] ?? labelLoc?.[1])?.split(/\.\s+/)[0] ?? hostedAt?.[1] ?? streetAddr?.[1] ?? null;
  if (rawLoc) out.location = rawLoc.replace(/[.,!;\s]+$/, "").trim().slice(0, 140);

  // 4. Price: "$15", "$20-$30", or "free entry / admission / no cover"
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

/** Tidies Instagram OpenGraph caption wrappers and extracts a crisp title + full caption. */
function parseInstagramMeta(rawTitle: string | null, rawDesc: string | null): { title: string | null; caption: string | null } {
  let caption: string | null = null;
  if (rawDesc) {
    // Format: `680 likes, 9 comments - room.sf on November 29, 2026: "actual caption...".`
    const m = /^\d[\d,.KMkm]*\s+likes?,\s+\d[\d,.KMkm]*\s+comments?\s*-\s*[^:]+:\s*"([\s\S]+?)"\.?\s*$/i.exec(rawDesc.trim());
    caption = (m ? m[1] : rawDesc).trim();
  }
  if (!caption && rawTitle) {
    const m = /on Instagram:\s*"([\s\S]+?)"?\s*$/i.exec(rawTitle.trim());
    if (m) caption = m[1].replace(/"$/, "").trim();
  }
  if (!caption) return { title: null, caption: null };

  // Build a crisp title from the first sentence/line of the caption (strip trailing hashtags).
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
    siteName: null,
  };

  const $ = cheerio.load(html);
  const meta = (name: string) =>
    $(`meta[property="${name}"]`).attr("content") ?? $(`meta[name="${name}"]`).attr("content") ?? null;

  const ogTitle = meta("og:title");
  const ogDesc = meta("og:description") ?? meta("description") ?? meta("twitter:description");
  result.siteName = meta("og:site_name");
  result.imageUrl = meta("og:image") ?? meta("twitter:image");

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
    result.description = cleanText(ogDesc, 600);
    rawCaptionForExtraction = [ogTitle, ogDesc].filter(Boolean).join("\n");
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
  }

  // Fill any missing structured fields (date, time, location, price) from caption text.
  if (rawCaptionForExtraction) {
    const guessed = extractDetailsFromText(rawCaptionForExtraction, refDate);
    result.date ??= guessed.date;
    result.startTime ??= guessed.startTime;
    result.endTime ??= guessed.endTime;
    result.location ??= guessed.location;
    result.priceText ??= guessed.priceText;
    result.isFree ??= guessed.isFree;
  }

  if (isUselessTitle(result.title, result.siteName)) result.title = null;
  return result;
}

/**
 * Reads OpenGraph + JSON-LD from a pasted link (Instagram post, Eventbrite, Partiful, etc.)
 * to prefill an activity. Users can always edit the result.
 */
export async function unfurl(url: string): Promise<UnfurlResult> {
  // Identify honestly as a link previewer first: platforms like Instagram serve full OpenGraph
  // tags to link previewers, whereas browser UAs receive an empty client-side shell.
  try {
    const previewHtml = await fetchText(url, { timeoutMs: 8000, headers: { "User-Agent": PREVIEW_UA } });
    const parsed = parseUnfurlHtml(previewHtml, url);
    if (parsed.title || parsed.description || parsed.imageUrl) return parsed;
  } catch {
    // Fall through to standard browser UA below.
  }

  const browserHtml = await fetchText(url, { timeoutMs: 8000 });
  return parseUnfurlHtml(browserHtml, url);
}
