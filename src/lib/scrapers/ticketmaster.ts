import type { ScrapedEvent, Scraper } from "./types";
import { fetchJson } from "./util";

type TMEvent = {
  id: string;
  name: string;
  url?: string;
  info?: string;
  pleaseNote?: string;
  images?: { url: string; width: number; ratio?: string }[];
  dates?: { start?: { localDate?: string; localTime?: string; dateTBA?: boolean }; status?: { code?: string } };
  priceRanges?: { min?: number; max?: number; currency?: string }[];
  classifications?: { segment?: { name?: string }; genre?: { name?: string } }[];
  _embedded?: {
    venues?: {
      name?: string;
      address?: { line1?: string };
      city?: { name?: string };
      state?: { stateCode?: string };
      postalCode?: string;
      location?: { latitude?: string; longitude?: string };
    }[];
  };
};

type TMResponse = { _embedded?: { events?: TMEvent[] }; page?: { totalPages?: number } };

export function mapTicketmaster(list: TMEvent[]): ScrapedEvent[] {
  return list
    .filter((e) => e.dates?.start?.localDate && !/parking|upgrade|voucher|add-on|gift card/i.test(e.name))
    .filter((e) => e.dates?.status?.code !== "cancelled")
    .map((e) => {
      const v = e._embedded?.venues?.[0];
      const img = [...(e.images ?? [])].sort((a, b) => b.width - a.width).find((i) => i.ratio === "16_9") ?? e.images?.[0];
      const pr = e.priceRanges ?? [];
      const mins = pr.map((p) => p.min).filter((n): n is number => typeof n === "number");
      const maxs = pr.map((p) => p.max).filter((n): n is number => typeof n === "number");
      const c = e.classifications?.[0];
      return {
        source: "ticketmaster",
        sourceId: e.id,
        title: e.name,
        description: e.info ?? e.pleaseNote ?? null,
        url: e.url ?? `https://www.ticketmaster.com/event/${e.id}`,
        imageUrl: img?.url ?? null,
        venue: v?.name ?? null,
        address: [v?.address?.line1, v?.city?.name, v?.state?.stateCode, v?.postalCode].filter(Boolean).join(", ") || null,
        city: v?.city?.name ?? null,
        lat: v?.location?.latitude ? Number(v.location.latitude) : null,
        lng: v?.location?.longitude ? Number(v.location.longitude) : null,
        date: e.dates!.start!.localDate!,
        startTime: e.dates?.start?.dateTBA ? null : (e.dates?.start?.localTime?.slice(0, 5) ?? null),
        priceMin: mins.length ? Math.min(...mins) : null,
        priceMax: maxs.length ? Math.max(...maxs) : null,
        tags: [c?.segment?.name, c?.genre?.name].filter((t): t is string => !!t && t !== "Undefined"),
        category:
          c?.segment?.name === "Music" ? "music" : c?.segment?.name === "Sports" ? "sports" : c?.segment?.name === "Arts & Theatre" ? "arts" : c?.segment?.name === "Film" ? "film" : null,
      } satisfies ScrapedEvent;
    });
}

/** Ticketmaster Discovery API: free key at https://developer.ticketmaster.com */
export const ticketmaster: Scraper = {
  name: "ticketmaster",
  enabled: () => !!process.env.TICKETMASTER_API_KEY,
  async scrape({ days, log }) {
    const key = process.env.TICKETMASTER_API_KEY!;
    const start = `${days[0]}T00:00:00Z`;
    const end = `${days[days.length - 1]}T23:59:59Z`;
    const out: TMEvent[] = [];
    for (let page = 0; page < 4; page++) {
      const params = new URLSearchParams({
        apikey: key,
        latlong: "37.7749,-122.4194",
        radius: "35",
        unit: "miles",
        startDateTime: start,
        endDateTime: end,
        size: "200",
        sort: "date,asc",
        page: String(page),
      });
      try {
        const res = await fetchJson<TMResponse>(`https://app.ticketmaster.com/discovery/v2/events.json?${params}`);
        out.push(...(res._embedded?.events ?? []));
        if (!res.page?.totalPages || page + 1 >= res.page.totalPages) break;
      } catch (err) {
        log(`ticketmaster page ${page}: ${(err as Error).message}`);
        break;
      }
    }
    return mapTicketmaster(out);
  },
};
