import * as cheerio from "cheerio";
import type { ScrapedEvent, Scraper } from "./types";
import { absUrl, extractMicrodataEvents, fetchText, mapLimit, parseLooseTime } from "./util";

const BASE = "https://www.sfstation.com";

/** SF Station calendar pages (`/calendar/MM-DD-YYYY`) use schema.org microdata. */
export function parseSfStationDay(html: string, date: string): ScrapedEvent[] {
  const $ = cheerio.load(html);
  return extractMicrodataEvents($, BASE)
    .map(({ event: e, el }) => {
      const $el = $(el);
      const href = $el
        .find("a[href]")
        .toArray()
        .map((a) => $(a).attr("href")!)
        .find((h) => /-e\d+\/?$/.test(h));
      const url = absUrl(href, BASE);
      const timeText = $el.find(".event-time").first().text().trim();
      if (!e.name || !url) return null;
      return {
        source: "sfstation",
        sourceId: `${href}#${date}`,
        title: e.name,
        description: timeText ? `When: ${timeText}` : e.description,
        url,
        imageUrl: e.image,
        venue: e.venue,
        address: e.address,
        city: e.city,
        date,
        startTime: parseLooseTime(timeText),
        endTime: null,
        priceMin: e.priceMin,
        priceMax: e.priceMax,
        isFree: e.isFree,
      } satisfies ScrapedEvent;
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);
}

export const sfstation: Scraper = {
  name: "sfstation",
  enabled: () => true,
  async scrape({ days, log }) {
    const results = await mapLimit(days, 3, async (d) => {
      const [y, m, dd] = d.split("-");
      const url = `${BASE}/calendar/${m}-${dd}-${y}`;
      try {
        return parseSfStationDay(await fetchText(url), d);
      } catch (err) {
        log(`sfstation ${url}: ${(err as Error).message}`);
        return [];
      }
    });
    return results.flat();
  },
};
