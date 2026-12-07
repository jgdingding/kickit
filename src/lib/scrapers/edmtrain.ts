import { isDaytime } from "@/lib/categories";
import type { ScrapedEvent, Scraper } from "./types";
import { fetchJson } from "./util";

type EDMEvent = {
  id: number;
  link: string;
  name?: string | null;
  ages?: string | null;
  festivalInd?: boolean;
  date: string;
  startTime?: string | null;
  endTime?: string | null;
  venue?: { name?: string; location?: string; address?: string; latitude?: number; longitude?: number };
  artistList?: { name: string }[];
};

export function mapEdmtrain(list: EDMEvent[]): ScrapedEvent[] {
  return list.map((e) => {
    const artists = (e.artistList ?? []).map((a) => a.name);
    const title = e.name || artists.slice(0, 4).join(", ") || "EDM show";
    const desc = [artists.length ? `Lineup: ${artists.join(", ")}` : null, e.ages ? `Ages: ${e.ages}` : null]
      .filter(Boolean)
      .join(" · ");
    return {
      source: "edmtrain",
      sourceId: String(e.id),
      title: e.venue?.name && !e.name ? `${title} @ ${e.venue.name}` : title,
      description: desc || null,
      url: e.link,
      venue: e.venue?.name ?? null,
      address: e.venue?.address ?? e.venue?.location ?? null,
      city: e.venue?.location?.split(",")[0] ?? null,
      lat: e.venue?.latitude ?? null,
      lng: e.venue?.longitude ?? null,
      date: e.date,
      startTime: e.startTime?.slice(0, 5) ?? null,
      endTime: e.endTime?.slice(0, 5) ?? null,
      category: isDaytime(e.startTime?.slice(0, 5)) ? "music" : "nightlife",
      tags: [e.festivalInd ? "festival" : "edm"],
    } satisfies ScrapedEvent;
  });
}

/** EDMTrain API: free key at https://edmtrain.com/api-documentation (attribution required). */
export const edmtrain: Scraper = {
  name: "edmtrain",
  enabled: () => !!process.env.EDMTRAIN_API_KEY,
  async scrape({ days, log }) {
    const key = process.env.EDMTRAIN_API_KEY!;
    let locationIds = process.env.EDMTRAIN_LOCATION_IDS;
    if (!locationIds) {
      const loc = await fetchJson<{ data?: { id: number }[] }>(
        `https://edmtrain.com/api/locations?state=California&city=San%20Francisco&client=${key}`,
      );
      locationIds = loc.data?.map((l) => l.id).join(",");
    }
    if (!locationIds) {
      log("edmtrain: could not resolve San Francisco location id");
      return [];
    }
    const params = new URLSearchParams({
      locationIds,
      startDate: days[0],
      endDate: days[days.length - 1],
      client: key,
    });
    const res = await fetchJson<{ data?: EDMEvent[]; success?: boolean; message?: string }>(
      `https://edmtrain.com/api/events?${params}`,
    );
    if (res.success === false) throw new Error(res.message ?? "edmtrain error");
    return mapEdmtrain(res.data ?? []);
  },
};
