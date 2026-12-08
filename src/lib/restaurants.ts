import "server-only";
import { checkQuota, getCached, incrementMonthlyUsage, setCached } from "@/lib/api-cache";
import {
  DINING_LOCATIONS,
  isMatchingPlace,
  normalizeGooglePlace,
  type GooglePlaceRaw,
  type PlaceSearchResult,
} from "@/lib/restaurants-shared";

export * from "@/lib/restaurants-shared";

export function isGooglePlacesEnabled(): boolean {
  return Boolean(process.env.GOOGLE_PLACES_API_KEY?.trim());
}

export function getGooglePlacesMonthlyLimit(): number {
  const parsed = Number.parseInt(process.env.GOOGLE_PLACES_MONTHLY_LIMIT ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 900;
}

export async function searchRestaurants(params: {
  query?: string;
  cuisine?: string;
  location?: string;
  minRating?: number;
  priceTiers?: string[];
  nearLat?: number | null;
  nearLng?: number | null;
}): Promise<{
  configured: boolean;
  cached: boolean;
  quotaExceeded: boolean;
  usage?: { used: number; limit: number };
  results: PlaceSearchResult[];
}> {
  if (!isGooglePlacesEnabled()) {
    return { configured: false, cached: false, quotaExceeded: false, results: [] };
  }

  const qParts = [
    params.query?.trim(),
    params.cuisine?.trim(),
    params.location?.trim() ? `in ${params.location.trim()}, CA` : "in San Francisco Bay Area",
  ].filter(Boolean);
  const textQuery = qParts.length ? `${qParts.join(" ")} restaurant` : "best restaurants in San Francisco";

  const locPreset = DINING_LOCATIONS.find((l) => l.label.toLowerCase() === (params.location ?? "").trim().toLowerCase());
  const centerLat = params.nearLat ?? locPreset?.lat ?? 37.7749;
  const centerLng = params.nearLng ?? locPreset?.lng ?? -122.4194;
  const radius = params.nearLat != null ? 2500 : 12000;

  const cacheKey = `places:v1:${textQuery.toLowerCase()}|${centerLat.toFixed(3)},${centerLng.toFixed(3)}|${radius}`;
  const limit = getGooglePlacesMonthlyLimit();
  const quota = await checkQuota("google_places", limit);
  const cached = await getCached<PlaceSearchResult[]>(cacheKey);

  const filterResults = (list: PlaceSearchResult[]) =>
    list.filter((r) => {
      if (params.minRating && (r.rating == null || r.rating < params.minRating)) return false;
      if (params.priceTiers?.length && (!r.priceTier || !params.priceTiers.includes(r.priceTier))) return false;
      return true;
    });

  if (cached) {
    return {
      configured: true,
      cached: true,
      quotaExceeded: false,
      usage: { used: quota.used, limit },
      results: filterResults(cached),
    };
  }

  if (!quota.allowed) {
    return {
      configured: true,
      cached: false,
      quotaExceeded: true,
      usage: { used: quota.used, limit },
      results: [],
    };
  }

  const body = {
    textQuery,
    maxResultCount: 16,
    languageCode: "en",
    locationBias: {
      circle: {
        center: { latitude: centerLat, longitude: centerLng },
        radius,
      },
    },
  };

  const fieldMask = [
    "places.id",
    "places.displayName",
    "places.formattedAddress",
    "places.shortFormattedAddress",
    "places.location",
    "places.rating",
    "places.userRatingCount",
    "places.priceLevel",
    "places.primaryTypeDisplayName",
    "places.googleMapsUri",
    "places.editorialSummary",
  ].join(",");

  const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": process.env.GOOGLE_PLACES_API_KEY!.trim(),
      "X-Goog-FieldMask": fieldMask,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12_000),
    cache: "no-store",
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Google Places returned ${res.status}${errText ? `: ${errText.slice(0, 140)}` : ""}`);
  }

  const used = await incrementMonthlyUsage("google_places");
  const json = (await res.json()) as { places?: GooglePlaceRaw[] };
  const normalized = (json.places ?? []).map(normalizeGooglePlace).filter((x): x is PlaceSearchResult => x !== null);

  await setCached(cacheKey, "google_places", normalized, 12 * 3600);
  return {
    configured: true,
    cached: false,
    quotaExceeded: false,
    usage: { used, limit },
    results: filterResults(normalized),
  };
}

/**
 * Exact-place lookup for enriching a Google Maps link.
 * Does NOT append "restaurant" (so cafes, bakeries, dessert shops, bars all match)
 * and strictly verifies both name similarity and pin proximity before returning a match.
 */
export async function lookupPlaceByNameAndCoords(params: {
  name: string;
  lat: number | null;
  lng: number | null;
}): Promise<PlaceSearchResult | null> {
  if (!isGooglePlacesEnabled()) return null;
  const name = params.name.trim();
  if (!name) return null;

  const latKey = params.lat != null ? params.lat.toFixed(4) : "none";
  const lngKey = params.lng != null ? params.lng.toFixed(4) : "none";
  const cacheKey = `places:lookup:v1:${name.toLowerCase()}|${latKey},${lngKey}`;
  const cached = await getCached<PlaceSearchResult | null>(cacheKey);
  if (cached !== null) return cached;

  const limit = getGooglePlacesMonthlyLimit();
  const quota = await checkQuota("google_places", limit);
  if (!quota.allowed) return null;

  const body: Record<string, unknown> = {
    textQuery: name,
    maxResultCount: 5,
    languageCode: "en",
  };
  if (params.lat != null && params.lng != null) {
    body.locationBias = {
      circle: {
        center: { latitude: params.lat, longitude: params.lng },
        radius: 250,
      },
    };
  }

  const fieldMask = [
    "places.id",
    "places.displayName",
    "places.formattedAddress",
    "places.shortFormattedAddress",
    "places.location",
    "places.rating",
    "places.userRatingCount",
    "places.priceLevel",
    "places.primaryTypeDisplayName",
    "places.googleMapsUri",
    "places.editorialSummary",
  ].join(",");

  const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": process.env.GOOGLE_PLACES_API_KEY!.trim(),
      "X-Goog-FieldMask": fieldMask,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
    cache: "no-store",
  });
  if (!res.ok) return null;

  await incrementMonthlyUsage("google_places");
  const json = (await res.json()) as { places?: GooglePlaceRaw[] };
  const candidates = (json.places ?? []).map(normalizeGooglePlace).filter((x): x is PlaceSearchResult => x !== null);
  const match = candidates.find((c) => isMatchingPlace(name, params.lat, params.lng, c)) ?? null;

  if (match) {
    await setCached(cacheKey, "google_places", match, 24 * 3600);
  }
  return match;
}
