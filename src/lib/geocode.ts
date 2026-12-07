import { and, eq, gte, isNull, or, isNotNull, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { deriveLocation } from "@/lib/geo";
import { todayLA } from "@/lib/time";

const { events, venueGeocodes } = schema;

/** Normalizes a venue/address pair into a lookup key for the geocode cache. */
export function geocodeKey(venue?: string | null, address?: string | null, city?: string | null): string | null {
  const addr = address?.replace(/\s+/g, " ").trim();
  const ven = venue?.replace(/\s+/g, " ").trim();
  // Prefer street address when it looks specific; otherwise venue + city.
  let query: string | null = null;
  if (addr && /\d/.test(addr) && addr.length >= 6) {
    query = /ca\b|california/i.test(addr) ? addr : `${addr}, ${city || "San Francisco"}, CA`;
  } else if (ven && ven.length >= 3 && !/^(san francisco|bay area|all over|various|tba|online)/i.test(ven)) {
    query = `${ven}, ${city || "San Francisco"}, CA`;
  }
  if (!query) return null;
  return query.toLowerCase().replace(/\s+/g, " ").trim().slice(0, 220);
}

async function queryNominatim(q: string): Promise<{ lat: number; lng: number } | null> {
  const params = new URLSearchParams({
    q,
    format: "jsonv2",
    limit: "1",
    countrycodes: "us",
    // SF Bay Area bounding box (west,north,east,south)
    viewbox: "-123.1,38.7,-121.4,37.0",
    bounded: "1",
  });
  const res = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
    headers: {
      "User-Agent": "KickitHangoutPlanner/1.0 (https://kickit-one.vercel.app)",
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  if (!res.ok) return null;
  const list = (await res.json()) as { lat?: string; lon?: string }[];
  const hit = list?.[0];
  if (!hit?.lat || !hit?.lon) return null;
  const lat = Number(hit.lat);
  const lng = Number(hit.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng };
}

/**
 * Applies cached venue coordinates to events missing lat/lng, and geocodes up to
 * `maxNew` uncached unique venues via Nominatim (1 req/sec polite rate limit).
 */
export async function geocodeMissingEvents(
  opts: { maxNew?: number; timeBudgetMs?: number; log?: (m: string) => void } = {},
): Promise<{ appliedFromCache: number; newlyGeocoded: number; misses: number }> {
  const maxNew = opts.maxNew ?? 18;
  const deadline = Date.now() + (opts.timeBudgetMs ?? 25_000);
  const log = opts.log ?? ((m: string) => console.log(`[geocode] ${m}`));
  const db = await getDb();

  const rows = await db
    .select({
      id: events.id,
      venue: events.venue,
      address: events.address,
      city: events.city,
      neighborhood: events.neighborhood,
      area: events.area,
    })
    .from(events)
    .where(and(gte(events.date, todayLA()), isNull(events.lat), or(isNotNull(events.address), isNotNull(events.venue))));

  const byKey = new Map<string, typeof rows>();
  for (const r of rows) {
    const k = geocodeKey(r.venue, r.address, r.city);
    if (!k) continue;
    const list = byKey.get(k);
    if (list) list.push(r);
    else byKey.set(k, [r]);
  }
  const allKeys = [...byKey.keys()];
  if (!allKeys.length) return { appliedFromCache: 0, newlyGeocoded: 0, misses: 0 };

  const cached = new Map<string, { lat: number | null; lng: number | null }>();
  for (let i = 0; i < allKeys.length; i += 200) {
    const chunk = allKeys.slice(i, i + 200);
    const hits = await db.select().from(venueGeocodes).where(inArray(venueGeocodes.key, chunk));
    for (const h of hits) cached.set(h.key, { lat: h.lat, lng: h.lng });
  }

  let appliedFromCache = 0;
  let newlyGeocoded = 0;
  let misses = 0;

  const applyToEvents = async (key: string, lat: number, lng: number) => {
    const group = byKey.get(key) ?? [];
    for (const ev of group) {
      const loc = deriveLocation({ lat, lng, address: ev.address, city: ev.city, venue: ev.venue });
      await db
        .update(events)
        .set({
          lat,
          lng,
          neighborhood: ev.neighborhood ?? loc.neighborhood,
          area: ev.area ?? loc.area,
          city: ev.city ?? loc.city,
        })
        .where(eq(events.id, ev.id));
    }
    return group.length;
  };

  // 1. Apply everything already in cache (instant, zero HTTP calls).
  for (const [key, coords] of cached) {
    if (coords.lat != null && coords.lng != null) {
      appliedFromCache += await applyToEvents(key, coords.lat, coords.lng);
    }
  }

  // 2. Geocode uncached keys, prioritizing venues shared by the most events.
  const uncached = allKeys
    .filter((k) => !cached.has(k))
    .sort((a, b) => (byKey.get(b)?.length ?? 0) - (byKey.get(a)?.length ?? 0));

  for (const key of uncached) {
    if (newlyGeocoded + misses >= maxNew || Date.now() > deadline) break;
    try {
      const hit = await queryNominatim(key);
      await db
        .insert(venueGeocodes)
        .values({ key, lat: hit?.lat ?? null, lng: hit?.lng ?? null, geocodedAt: new Date() })
        .onConflictDoUpdate({
          target: venueGeocodes.key,
          set: { lat: hit?.lat ?? null, lng: hit?.lng ?? null, geocodedAt: new Date() },
        });
      if (hit) {
        await applyToEvents(key, hit.lat, hit.lng);
        newlyGeocoded++;
      } else {
        misses++;
      }
    } catch {
      misses++;
    }
    // Nominatim policy: max 1 request/second.
    if (newlyGeocoded + misses < maxNew && Date.now() + 1100 < deadline) {
      await new Promise((r) => setTimeout(r, 1050));
    }
  }

  log(`cache applied: ${appliedFromCache} events; new venues: ${newlyGeocoded} ok, ${misses} miss (${Math.max(0, uncached.length - newlyGeocoded - misses)} queued)`);
  return { appliedFromCache, newlyGeocoded, misses };
}
