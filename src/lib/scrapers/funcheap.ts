import type { ScrapedEvent, Scraper } from "./types";
import { extractJsonLdEvents, fetchText, mapLimit } from "./util";

const BASE = "https://sf.funcheap.com";

/** Funcheap per-day archive pages embed a JSON-LD list of Events (with prices). */
export function parseFuncheapDay(html: string, date: string): ScrapedEvent[] {
  return extractJsonLdEvents(html, BASE)
    .filter((e) => e.name && e.url)
    .map((e) => {
      // Multi-day events list their start for *this* day; fall back to the page date.
      const onDay = e.start?.date === date;
      const endsSameDay = e.end?.date === date;
      return {
        source: "funcheap",
        sourceId: `${e.url}#${date}`,
        title: e.name!,
        description: e.description,
        url: e.url!,
        imageUrl: e.image,
        venue: e.venue,
        address: e.address,
        city: e.city,
        lat: e.lat,
        lng: e.lng,
        date,
        startTime: onDay ? e.start?.time : null,
        endTime: endsSameDay ? e.end?.time : null,
        priceMin: e.priceMin,
        priceMax: e.priceMax,
        priceText: e.priceText,
        isFree: e.isFree ?? (/\bfree\b/i.test(e.name!) ? true : null),
      } satisfies ScrapedEvent;
    });
}

export const funcheap: Scraper = {
  name: "funcheap",
  enabled: () => true,
  async scrape({ days, log }) {
    const pages = days.flatMap((d) => {
      const [y, m, dd] = d.split("-");
      return [
        { date: d, url: `${BASE}/${y}/${m}/${dd}/` },
        { date: d, url: `${BASE}/${y}/${m}/${dd}/page/2/` },
      ];
    });
    const results = await mapLimit(pages, 3, async (p) => {
      try {
        return parseFuncheapDay(await fetchText(p.url), p.date);
      } catch (err) {
        // page/2 404s on quiet days; that's expected.
        if (!p.url.includes("/page/")) log(`funcheap ${p.date}: ${(err as Error).message}`);
        return [];
      }
    });
    return results.flat();
  },
};
