import * as cheerio from "cheerio";
import type { ScrapedEvent, Scraper } from "./types";
import { absUrl, extractMicrodataEvents, fetchText, mapLimit } from "./util";

const BASE = "https://dothebay.com";

/** DoTheBay day pages use schema.org microdata on each `.ds-listing` card. */
export function parseDoTheBayDay(html: string, date: string): ScrapedEvent[] {
  const $ = cheerio.load(html);
  return extractMicrodataEvents($, BASE)
    .filter(({ event }) => event.name && event.url)
    .map(({ event: e, el }) => {
      const $el = $(el);
      const style = $el.find(".ds-cover-image").attr("style") ?? "";
      const bg = /url\(['"]?([^'")]+)['"]?\)/.exec(style)?.[1];
      const permalink = $el.attr("data-permalink") ?? e.url!;
      const category = /ds-event-category-([a-z-]+)/.exec($el.attr("class") ?? "")?.[1];
      return {
        source: "dothebay",
        sourceId: `${permalink}#${date}`,
        title: e.name!,
        description: e.description,
        url: e.url!,
        imageUrl: absUrl(bg, BASE) ?? e.image,
        venue: e.venue,
        address: e.address,
        city: e.city,
        date,
        // Series events carry the series start date; the time of day still applies.
        startTime: e.start?.time ?? null,
        endTime: e.end?.date === date ? e.end?.time : null,
        priceMin: e.priceMin,
        priceMax: e.priceMax,
        isFree: e.isFree,
        tags: category ? [category.replace(/-/g, " ")] : [],
      } satisfies ScrapedEvent;
    });
}

export const dothebay: Scraper = {
  name: "dothebay",
  enabled: () => true,
  async scrape({ days, log }) {
    const pages = days.flatMap((d) => {
      const [y, m, dd] = d.split("-").map(Number);
      const url = `${BASE}/events/${y}/${m}/${dd}`;
      return [
        { date: d, url },
        { date: d, url: `${url}?page=2` },
      ];
    });
    const results = await mapLimit(pages, 3, async (p) => {
      try {
        return parseDoTheBayDay(await fetchText(p.url), p.date);
      } catch (err) {
        log(`dothebay ${p.url}: ${(err as Error).message}`);
        return [];
      }
    });
    return results.flat();
  },
};
