import * as cheerio from "cheerio";
import type { UnfurlResult } from "@/lib/types";
import { cleanText, extractJsonLdEvents, fetchText } from "@/lib/scrapers/util";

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

/**
 * Reads OpenGraph + JSON-LD from a pasted link (Instagram post, Eventbrite, Partiful, etc.)
 * to prefill an activity. Users can always edit the result.
 */
export async function unfurl(url: string): Promise<UnfurlResult> {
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
  const html = await fetchText(url, { timeoutMs: 8000 });
  const $ = cheerio.load(html);
  const meta = (name: string) =>
    $(`meta[property="${name}"]`).attr("content") ?? $(`meta[name="${name}"]`).attr("content") ?? null;

  result.title = cleanText(meta("og:title") ?? meta("twitter:title") ?? $("title").first().text(), 140);
  result.description = cleanText(meta("og:description") ?? meta("description") ?? meta("twitter:description"), 600);
  result.imageUrl = meta("og:image") ?? meta("twitter:image");
  result.siteName = meta("og:site_name");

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

  // Instagram's og:title is like `Name on Instagram: "caption..."`; tidy it.
  if (result.title && /on Instagram/i.test(result.title)) {
    const caption = /:\s*"(.+)"?$/.exec(result.title)?.[1];
    if (caption) result.title = cleanText(caption.replace(/"$/, ""), 100);
  }
  return result;
}
