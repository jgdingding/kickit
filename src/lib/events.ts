import { and, asc, eq, gte, ilike, isNull, lt, lte, or, sql, type SQL } from "drizzle-orm";
import { createHash } from "node:crypto";
import { getDb, schema } from "@/db";
import { categorizeEvent, isDaytime } from "@/lib/categories";
import { approximateCoords, deriveLocation, sanitizeBayAreaCoords } from "@/lib/geo";
import type { ScrapedEvent } from "@/lib/scrapers/types";
import { addDays, todayLA } from "@/lib/time";
import type { EventDTO } from "@/lib/types";

const { events } = schema;

export type EventFilters = {
  from?: string;
  to?: string;
  free?: boolean;
  maxPrice?: number;
  category?: string;
  area?: string;
  neighborhood?: string;
  q?: string;
  limit?: number;
};

export async function queryEvents(f: EventFilters): Promise<EventDTO[]> {
  const db = await getDb();
  const from = f.from ?? todayLA();
  const to = f.to ?? addDays(from, 7);
  const where: SQL[] = [gte(events.date, from), lte(events.date, to)];
  if (f.free) where.push(or(eq(events.isFree, true), eq(events.priceMin, 0))!);
  if (f.maxPrice != null)
    where.push(or(eq(events.isFree, true), lte(events.priceMin, f.maxPrice))!);
  if (f.category) {
    where.push(eq(events.category, f.category));
    // Nightlife means evening/late-night (5 PM – 4:59 AM), never morning/daytime events.
    if (f.category === "nightlife") {
      where.push(or(isNull(events.startTime), gte(events.startTime, "17:00"), lt(events.startTime, "05:00"))!);
    }
  }
  if (f.area) where.push(eq(events.area, f.area));
  if (f.neighborhood) where.push(eq(events.neighborhood, f.neighborhood));
  if (f.q) {
    const like = `%${f.q.replace(/[%_]/g, "")}%`;
    where.push(or(ilike(events.title, like), ilike(events.venue, like), ilike(events.description, like))!);
  }

  const rows = await db
    .select({
      id: events.id,
      source: events.source,
      title: events.title,
      description: events.description,
      url: events.url,
      imageUrl: events.imageUrl,
      venue: events.venue,
      address: events.address,
      city: events.city,
      neighborhood: events.neighborhood,
      area: events.area,
      lat: events.lat,
      lng: events.lng,
      date: events.date,
      startTime: events.startTime,
      endTime: events.endTime,
      priceMin: events.priceMin,
      priceMax: events.priceMax,
      priceText: events.priceText,
      isFree: events.isFree,
      category: events.category,
    })
    .from(events)
    .where(and(...where))
    .orderBy(asc(events.date), sql`${events.startTime} asc nulls last`, asc(events.title))
    .limit(Math.min(f.limit ?? 300, 1000));

  const enriched: EventDTO[] = rows.map((r) => {
    // Re-categorize any stale DB row that was tagged nightlife despite starting during the day.
    const category =
      r.category === "nightlife" && isDaytime(r.startTime)
        ? categorizeEvent([r.title, r.description?.slice(0, 300)], { startTime: r.startTime })
        : r.category;
    const exact = sanitizeBayAreaCoords(r.lat, r.lng);
    if (exact) {
      return { ...r, category, lat: exact.lat, lng: exact.lng, coordsApproximate: false };
    }
    const approx = approximateCoords(r.neighborhood, r.area, r.id);
    return { ...r, category, lat: approx?.lat ?? null, lng: approx?.lng ?? null, coordsApproximate: approx != null };
  });

  return dedupeByTitle(enriched);
}

/** The same event often appears on several sites. Keep the richest copy. */
function dedupeByTitle(rows: EventDTO[]): EventDTO[] {
  const norm = (s: string) => s.toLowerCase().replace(/\(.*?\)/g, "").replace(/[^a-z0-9]+/g, " ").trim().slice(0, 40);
  const score = (e: EventDTO) =>
    (e.priceMin != null || e.isFree != null ? 2 : 0) +
    (e.startTime ? 1 : 0) +
    (e.imageUrl ? 1 : 0) +
    (e.address ? 1 : 0) +
    (e.lat != null && !e.coordsApproximate ? 1 : 0);
  const best = new Map<string, EventDTO>();
  for (const e of rows) {
    const key = `${e.date}|${norm(e.title)}`;
    const cur = best.get(key);
    if (!cur || score(e) > score(cur)) best.set(key, e);
  }
  const keep = new Set(best.values());
  return rows.filter((r) => keep.has(r));
}

export async function getEventById(id: string) {
  const db = await getDb();
  const [row] = await db.select().from(events).where(eq(events.id, id)).limit(1);
  return row ?? null;
}

export async function listNeighborhoods(): Promise<{ area: string; neighborhood: string; count: number }[]> {
  const db = await getDb();
  const rows = await db
    .select({ area: events.area, neighborhood: events.neighborhood, count: sql<number>`count(*)::int` })
    .from(events)
    .where(gte(events.date, todayLA()))
    .groupBy(events.area, events.neighborhood);
  return rows
    .filter((r) => r.area && r.neighborhood)
    .map((r) => ({ area: r.area!, neighborhood: r.neighborhood!, count: Number(r.count) }))
    .sort((a, b) => b.count - a.count);
}

function eventId(source: string, sourceId: string) {
  return `${source}_${createHash("sha1").update(`${source}|${sourceId}`).digest("hex").slice(0, 16)}`;
}

/** Normalizes scraped events (category, neighborhood) and upserts them. */
export async function upsertEvents(list: ScrapedEvent[]): Promise<number> {
  if (!list.length) return 0;
  const db = await getDb();
  const seen = new Set<string>();
  const rows: (typeof events.$inferInsert)[] = [];
  for (const e of list) {
    const key = `${e.source}|${e.sourceId}`;
    if (seen.has(key) || !e.title || !e.date) continue;
    seen.add(key);
    const coords = sanitizeBayAreaCoords(e.lat, e.lng);
    const loc = deriveLocation({ lat: coords?.lat, lng: coords?.lng, address: e.address, city: e.city, venue: e.venue });
    rows.push({
      id: eventId(e.source, e.sourceId),
      source: e.source,
      sourceId: e.sourceId,
      title: e.title.slice(0, 300),
      description: e.description?.slice(0, 1500) ?? null,
      url: e.url,
      imageUrl: e.imageUrl ?? null,
      venue: e.venue ?? null,
      address: e.address ?? null,
      city: loc.city ?? e.city ?? null,
      neighborhood: loc.neighborhood,
      area: loc.area,
      lat: coords?.lat ?? null,
      lng: coords?.lng ?? null,
      date: e.date,
      startTime: e.startTime ?? null,
      endTime: e.endTime ?? null,
      priceMin: e.priceMin ?? null,
      priceMax: e.priceMax ?? null,
      priceText: e.priceText ?? null,
      isFree: e.isFree ?? (e.priceMin === 0 ? true : null),
      category: e.category ?? categorizeEvent([e.title, e.tags?.join(" "), e.description?.slice(0, 300)], { startTime: e.startTime }),
      tags: e.tags ?? [],
      scrapedAt: new Date(),
    });
  }

  const excluded = (col: string) => sql.raw(`excluded.${col}`);
  for (let i = 0; i < rows.length; i += 200) {
    await db
      .insert(events)
      .values(rows.slice(i, i + 200))
      .onConflictDoUpdate({
        target: [events.source, events.sourceId],
        set: {
          title: excluded("title"),
          description: excluded("description"),
          url: excluded("url"),
          imageUrl: excluded("image_url"),
          venue: excluded("venue"),
          address: excluded("address"),
          city: excluded("city"),
          neighborhood: sql`coalesce(excluded.neighborhood, ${events.neighborhood})`,
          area: sql`coalesce(excluded.area, ${events.area})`,
          lat: sql`coalesce(excluded.lat, ${events.lat})`,
          lng: sql`coalesce(excluded.lng, ${events.lng})`,
          date: excluded("date"),
          startTime: excluded("start_time"),
          endTime: excluded("end_time"),
          priceMin: excluded("price_min"),
          priceMax: excluded("price_max"),
          priceText: excluded("price_text"),
          isFree: excluded("is_free"),
          category: excluded("category"),
          tags: excluded("tags"),
          scrapedAt: excluded("scraped_at"),
        },
      });
  }
  return rows.length;
}

export async function pruneOldEvents(): Promise<void> {
  const db = await getDb();
  await db.delete(events).where(lt(events.date, addDays(todayLA(), -2)));
}
