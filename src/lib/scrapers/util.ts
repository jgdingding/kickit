import * as cheerio from "cheerio";
import type { AnyNode, Element } from "domhandler";
import { isoToLocal } from "@/lib/time";

export const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

export async function fetchText(url: string, init: { timeoutMs?: number; headers?: Record<string, string> } = {}) {
  const res = await fetch(url, {
    headers: {
      "User-Agent": USER_AGENT,
      Accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.9",
      ...init.headers,
    },
    signal: AbortSignal.timeout(init.timeoutMs ?? 15_000),
    redirect: "follow",
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  return res.text();
}

export async function fetchJson<T = unknown>(url: string, timeoutMs = 15_000): Promise<T> {
  const text = await fetchText(url, { timeoutMs, headers: { Accept: "application/json" } });
  return JSON.parse(text) as T;
}

/** Runs `fn` over `items` with at most `limit` in flight. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return out;
}

const decoder = cheerio.load("");
/** Decodes HTML entities and strips tags. */
export function cleanText(s: unknown, max = 2000): string | null {
  if (s == null) return null;
  const str = String(s);
  if (!str.trim()) return null;
  const text = decoder(`<div>${str}</div>`).text();
  const out = text.replace(/\s+/g, " ").trim();
  return out ? out.slice(0, max) : null;
}

export function toNumber(v: unknown): number | null {
  if (v == null || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  // Preserve leading minus sign so western longitudes (-122.4) aren't flipped into China (+122.4)!
  const match = /-?\d+(?:\.\d+)?/.exec(String(v).replace(/,/g, ""));
  if (!match) return null;
  const n = Number(match[0]);
  return Number.isFinite(n) ? n : null;
}

/** "7:30pm" / "7pm" / "noon" / "19:00" -> "HH:mm" (first time found). */
export function parseLooseTime(text: string | null | undefined): string | null {
  if (!text) return null;
  if (/\bnoon\b/i.test(text)) return "12:00";
  const m = /(\d{1,2})(?::(\d{2}))?\s*([ap])\.?\s*m\.?/i.exec(text);
  if (m) {
    let h = Number(m[1]) % 12;
    if (m[3].toLowerCase() === "p") h += 12;
    return `${String(h).padStart(2, "0")}:${m[2] ?? "00"}`;
  }
  const m24 = /\b([01]?\d|2[0-3]):([0-5]\d)\b/.exec(text);
  if (m24) return `${m24[1].padStart(2, "0")}:${m24[2]}`;
  return null;
}

export function absUrl(href: string | undefined | null, base: string): string | null {
  if (!href) return null;
  try {
    return new URL(href, base).toString();
  } catch {
    return null;
  }
}

/** Finds a balanced JSON object starting at the first "{" after `marker`. */
export function extractJsonAfter(html: string, marker: string): unknown | null {
  const at = html.indexOf(marker);
  if (at < 0) return null;
  const start = html.indexOf("{", at);
  if (start < 0) return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < html.length; i++) {
    const c = html[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(html.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// schema.org Event extraction (JSON-LD + microdata)
// ---------------------------------------------------------------------------

export type SchemaEvent = {
  name: string | null;
  description: string | null;
  url: string | null;
  image: string | null;
  start: { date: string; time: string | null } | null;
  end: { date: string; time: string | null } | null;
  venue: string | null;
  address: string | null;
  city: string | null;
  lat: number | null;
  lng: number | null;
  priceMin: number | null;
  priceMax: number | null;
  priceText: string | null;
  isFree: boolean | null;
};

type Obj = Record<string, unknown>;

const isEventType = (t: unknown): boolean =>
  Array.isArray(t) ? t.some(isEventType) : typeof t === "string" && /Event$|^Festival$|^Event$/.test(t.replace(/^.*\//, ""));

function first<T = unknown>(v: unknown): T | undefined {
  return (Array.isArray(v) ? v[0] : v) as T | undefined;
}

function str(v: unknown): string | null {
  const x = first(v);
  if (x == null) return null;
  if (typeof x === "object") {
    const o = x as Obj;
    return str(o.url ?? o.contentUrl ?? o["@id"] ?? o.name ?? null);
  }
  return String(x);
}

function normalizeEvent(e: Obj, baseUrl: string): SchemaEvent {
  const loc = first<Obj | string>(e.location);
  let venue: string | null = null;
  let address: string | null = null;
  let city: string | null = null;
  let lat: number | null = null;
  let lng: number | null = null;
  if (typeof loc === "string") {
    address = loc;
  } else if (loc && typeof loc === "object") {
    venue = cleanText(str(loc.name), 200);
    const addr = first<Obj | string>(loc.address);
    if (typeof addr === "string") address = cleanText(addr, 300);
    else if (addr && typeof addr === "object") {
      city = str(addr.addressLocality);
      address =
        [addr.streetAddress, addr.addressLocality, addr.addressRegion, addr.postalCode]
          .map((x) => str(x)?.trim())
          .filter(Boolean)
          .join(", ") || null;
    }
    const geo = first<Obj>(loc.geo);
    if (geo) {
      lat = toNumber(geo.latitude);
      lng = toNumber(geo.longitude);
    }
  }

  let priceMin: number | null = null;
  let priceMax: number | null = null;
  let priceText: string | null = null;
  const offers = Array.isArray(e.offers) ? (e.offers as Obj[]) : e.offers ? [e.offers as Obj] : [];
  const prices: number[] = [];
  for (const o of offers) {
    for (const k of ["price", "lowPrice", "highPrice", "minPrice", "maxPrice"]) {
      const n = toNumber(o?.[k]);
      if (n != null) prices.push(n);
    }
    if (!priceText && typeof o?.price === "string" && /[a-z]/i.test(o.price)) priceText = o.price;
  }
  if (prices.length) {
    priceMin = Math.min(...prices);
    priceMax = Math.max(...prices);
  }
  const free = e.isAccessibleForFree === true || e.isAccessibleForFree === "true" || (prices.length > 0 && priceMax === 0);

  return {
    name: cleanText(str(e.name), 300),
    description: cleanText(str(e.description), 1500),
    url: absUrl(str(e.url), baseUrl),
    image: absUrl(str(e.image), baseUrl),
    start: isoToLocal(str(e.startDate)),
    end: isoToLocal(str(e.endDate)),
    venue,
    address,
    city,
    lat,
    lng,
    priceMin,
    priceMax,
    priceText,
    isFree: free ? true : prices.length ? false : null,
  };
}

export function extractJsonLdEvents(html: string, baseUrl: string): SchemaEvent[] {
  const $ = cheerio.load(html);
  const out: SchemaEvent[] = [];
  const visit = (node: unknown, depth = 0) => {
    if (!node || depth > 8) return;
    if (Array.isArray(node)) return node.forEach((n) => visit(n, depth + 1));
    if (typeof node !== "object") return;
    const o = node as Obj;
    if (isEventType(o["@type"])) {
      out.push(normalizeEvent(o, baseUrl));
      return;
    }
    for (const key of ["@graph", "itemListElement", "item", "mainEntity", "subEvent", "event"]) {
      if (o[key]) visit(o[key], depth + 1);
    }
  };
  $('script[type="application/ld+json"]').each((_, el) => {
    const raw = $(el).contents().text();
    try {
      visit(JSON.parse(raw));
    } catch {
      // Some sites emit slightly broken JSON-LD; try stripping control chars.
      try {
        visit(JSON.parse(raw.replace(/[\u0000-\u001f]+/g, " ")));
      } catch {
        /* ignore */
      }
    }
  });
  return out;
}

function microValue($: cheerio.CheerioAPI, el: Element, baseUrl: string): string | undefined {
  const $el = $(el);
  const tag = el.tagName.toLowerCase();
  const content = $el.attr("content");
  if (content != null) return content;
  if (["a", "link", "area"].includes(tag)) return absUrl($el.attr("href"), baseUrl) ?? undefined;
  if (["img", "audio", "video", "source", "iframe", "embed"].includes(tag))
    return absUrl($el.attr("src"), baseUrl) ?? undefined;
  if (tag === "time") return $el.attr("datetime") ?? $el.text().trim();
  if (tag === "data" || tag === "meter") return $el.attr("value");
  return $el.text().replace(/\s+/g, " ").trim();
}

function readMicroItem($: cheerio.CheerioAPI, scope: Element, baseUrl: string): Obj {
  const props: Obj = {};
  $(scope)
    .find("[itemprop]")
    .each((_, node) => {
      const el = node as Element;
      const owner = $(el).parent().closest("[itemscope]")[0] as AnyNode | undefined;
      if (owner !== scope) return;
      const names = ($(el).attr("itemprop") ?? "").split(/\s+/).filter(Boolean);
      const value = $(el).is("[itemscope]") ? readMicroItem($, el, baseUrl) : microValue($, el, baseUrl);
      for (const n of names) if (props[n] === undefined) props[n] = value;
    });
  return props;
}

export type MicroEvent = { event: SchemaEvent; el: Element };

export function extractMicrodataEvents($: cheerio.CheerioAPI, baseUrl: string): MicroEvent[] {
  const out: MicroEvent[] = [];
  $("[itemscope][itemtype]").each((_, node) => {
    const el = node as Element;
    const type = $(el).attr("itemtype") ?? "";
    if (!isEventType(type.split(/\s+/).map((t) => t.replace(/^.*\//, "")))) return;
    // Skip events nested inside another event (sub-events).
    const props = readMicroItem($, el, baseUrl);
    out.push({ event: normalizeEvent(props, baseUrl), el });
  });
  return out;
}
