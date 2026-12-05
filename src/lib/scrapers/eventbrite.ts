import type { ScrapedEvent, Scraper } from "./types";
import { cleanText, extractJsonAfter, extractJsonLdEvents, fetchText, mapLimit, toNumber } from "./util";

type EBResult = {
  id?: string;
  name?: string;
  summary?: string;
  start_date?: string;
  start_time?: string;
  end_date?: string;
  end_time?: string;
  url?: string;
  is_online_event?: boolean;
  is_cancelled?: boolean | null;
  image?: { url?: string; original?: { url?: string } };
  primary_venue?: {
    name?: string;
    address?: {
      localized_address_display?: string;
      city?: string;
      latitude?: string;
      longitude?: string;
    };
  };
  tags?: { display_name?: string; prefix?: string }[];
  ticket_availability?: {
    is_free?: boolean;
    minimum_ticket_price?: { major_value?: string };
    maximum_ticket_price?: { major_value?: string };
  } | null;
};

/**
 * Eventbrite search pages embed `window.__SERVER_DATA__` with full results (incl. times).
 * Falls back to the page's JSON-LD ItemList (date only) if that blob changes shape.
 */
export function parseEventbrite(html: string): ScrapedEvent[] {
  const data = extractJsonAfter(html, "window.__SERVER_DATA__") as
    | { search_data?: { events?: { results?: EBResult[] } } }
    | null;
  const results = data?.search_data?.events?.results;
  if (Array.isArray(results) && results.length) {
    return results
      .filter((r) => r.name && r.url && r.start_date && !r.is_online_event && !r.is_cancelled)
      .map((r) => {
        const ta = r.ticket_availability;
        const min = toNumber(ta?.minimum_ticket_price?.major_value);
        const max = toNumber(ta?.maximum_ticket_price?.major_value);
        const addr = r.primary_venue?.address;
        return {
          source: "eventbrite",
          sourceId: String(r.id ?? r.url),
          title: cleanText(r.name, 300)!,
          description: cleanText(r.summary, 1500),
          url: r.url!,
          imageUrl: r.image?.original?.url ?? r.image?.url ?? null,
          venue: r.primary_venue?.name ?? null,
          address: addr?.localized_address_display ?? null,
          city: addr?.city ?? null,
          lat: toNumber(addr?.latitude),
          lng: toNumber(addr?.longitude),
          date: r.start_date!,
          startTime: r.start_time ?? null,
          endTime: r.end_date === r.start_date ? (r.end_time ?? null) : null,
          priceMin: min,
          priceMax: max,
          isFree: ta?.is_free ?? (min === 0 ? true : null),
          tags: (r.tags ?? []).filter((t) => t.prefix?.startsWith("Eventbrite")).map((t) => t.display_name!).filter(Boolean),
        } satisfies ScrapedEvent;
      });
  }

  return extractJsonLdEvents(html, "https://www.eventbrite.com")
    .filter((e) => e.name && e.url && e.start)
    .map((e) => ({
      source: "eventbrite",
      sourceId: e.url!.match(/(\d{6,})/)?.[1] ?? e.url!,
      title: e.name!,
      description: e.description,
      url: e.url!,
      imageUrl: e.image,
      venue: e.venue,
      address: e.address,
      city: e.city,
      lat: e.lat,
      lng: e.lng,
      date: e.start!.date,
      startTime: e.start!.time,
      endTime: null,
      priceMin: e.priceMin,
      priceMax: e.priceMax,
      isFree: e.isFree,
    }));
}

export const eventbrite: Scraper = {
  name: "eventbrite",
  enabled: () => true,
  async scrape({ log }) {
    const base = "https://www.eventbrite.com/d/ca--san-francisco";
    const urls = [
      `${base}/events--this-weekend/`,
      `${base}/events--this-weekend/?page=2`,
      `${base}/events--this-weekend/?page=3`,
      `${base}/events--next-week/`,
      `${base}/events--next-week/?page=2`,
      `${base}/free--events--this-weekend/`,
    ];
    const results = await mapLimit(urls, 2, async (url) => {
      try {
        const list = parseEventbrite(await fetchText(url));
        // The "free" listing tells us price even when the blob doesn't.
        return url.includes("/free--") ? list.map((e) => ({ ...e, isFree: true, priceMin: 0 })) : list;
      } catch (err) {
        log(`eventbrite ${url}: ${(err as Error).message}`);
        return [];
      }
    });
    return results.flat();
  },
};
