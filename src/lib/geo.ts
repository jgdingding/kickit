/**
 * Lightweight, offline geo helpers for the Bay Area: map coordinates or an address
 * to a neighborhood (inside SF) or a city, and a broader "area" for filtering.
 */

export type Area = "San Francisco" | "East Bay" | "Peninsula" | "South Bay" | "North Bay";
export const AREAS: Area[] = ["San Francisco", "East Bay", "Peninsula", "South Bay", "North Bay"];

type Place = { name: string; lat: number; lng: number };

export const SF_NEIGHBORHOODS: Place[] = [
  { name: "Mission", lat: 37.7599, lng: -122.4148 },
  { name: "SoMa", lat: 37.7785, lng: -122.4056 },
  { name: "SoMa", lat: 37.7722, lng: -122.4115 }, // Western SoMa (11th St corridor)
  { name: "Financial District", lat: 37.7946, lng: -122.3999 },
  { name: "Embarcadero", lat: 37.7955, lng: -122.3937 },
  { name: "North Beach", lat: 37.8061, lng: -122.4103 },
  { name: "Chinatown", lat: 37.7941, lng: -122.4078 },
  { name: "Union Square", lat: 37.788, lng: -122.4075 },
  { name: "Tenderloin", lat: 37.7847, lng: -122.4141 },
  { name: "Civic Center", lat: 37.7793, lng: -122.4176 },
  { name: "Hayes Valley", lat: 37.7759, lng: -122.4245 },
  { name: "Castro", lat: 37.7609, lng: -122.435 },
  { name: "Noe Valley", lat: 37.7502, lng: -122.4337 },
  { name: "Haight-Ashbury", lat: 37.7692, lng: -122.4481 },
  { name: "Lower Haight", lat: 37.7718, lng: -122.4316 },
  { name: "Western Addition", lat: 37.781, lng: -122.433 },
  { name: "Japantown", lat: 37.7853, lng: -122.4295 },
  { name: "Pacific Heights", lat: 37.7925, lng: -122.4382 },
  { name: "Marina", lat: 37.803, lng: -122.437 },
  { name: "Russian Hill", lat: 37.8011, lng: -122.4194 },
  { name: "Nob Hill", lat: 37.793, lng: -122.4161 },
  { name: "Fisherman's Wharf", lat: 37.808, lng: -122.4177 },
  { name: "Potrero Hill", lat: 37.7605, lng: -122.4009 },
  { name: "Dogpatch", lat: 37.758, lng: -122.388 },
  { name: "Mission Bay", lat: 37.7706, lng: -122.391 },
  { name: "Bernal Heights", lat: 37.7389, lng: -122.4152 },
  { name: "Inner Richmond", lat: 37.78, lng: -122.465 },
  { name: "Outer Richmond", lat: 37.7775, lng: -122.495 },
  { name: "Inner Sunset", lat: 37.76, lng: -122.469 },
  { name: "Outer Sunset", lat: 37.755, lng: -122.495 },
  { name: "Golden Gate Park", lat: 37.7694, lng: -122.4862 },
  { name: "Presidio", lat: 37.7989, lng: -122.4662 },
  { name: "Bayview", lat: 37.729, lng: -122.392 },
  { name: "Excelsior", lat: 37.7244, lng: -122.4272 },
  { name: "Glen Park", lat: 37.734, lng: -122.433 },
  { name: "Twin Peaks", lat: 37.752, lng: -122.447 },
  { name: "Lake Merced", lat: 37.723, lng: -122.48 },
  { name: "Treasure Island", lat: 37.8235, lng: -122.3706 },
];

const CITIES: (Place & { area: Area })[] = [
  // East Bay
  { name: "Oakland", lat: 37.8044, lng: -122.2712, area: "East Bay" },
  { name: "Berkeley", lat: 37.8715, lng: -122.273, area: "East Bay" },
  { name: "Emeryville", lat: 37.8313, lng: -122.2852, area: "East Bay" },
  { name: "Alameda", lat: 37.7652, lng: -122.2416, area: "East Bay" },
  { name: "Albany", lat: 37.8869, lng: -122.2978, area: "East Bay" },
  { name: "El Cerrito", lat: 37.9161, lng: -122.3108, area: "East Bay" },
  { name: "Richmond", lat: 37.9358, lng: -122.3478, area: "East Bay" },
  { name: "San Leandro", lat: 37.7249, lng: -122.1561, area: "East Bay" },
  { name: "Hayward", lat: 37.6688, lng: -122.0808, area: "East Bay" },
  { name: "Fremont", lat: 37.5485, lng: -121.9886, area: "East Bay" },
  { name: "Walnut Creek", lat: 37.9101, lng: -122.0652, area: "East Bay" },
  { name: "Concord", lat: 37.978, lng: -122.0311, area: "East Bay" },
  { name: "Lafayette", lat: 37.8858, lng: -122.118, area: "East Bay" },
  { name: "Orinda", lat: 37.8771, lng: -122.1797, area: "East Bay" },
  { name: "Pleasanton", lat: 37.6624, lng: -121.8747, area: "East Bay" },
  { name: "Livermore", lat: 37.6819, lng: -121.768, area: "East Bay" },
  { name: "Danville", lat: 37.8216, lng: -121.9999, area: "East Bay" },
  { name: "Dublin", lat: 37.7022, lng: -121.9358, area: "East Bay" },
  // Peninsula
  { name: "Daly City", lat: 37.6879, lng: -122.4702, area: "Peninsula" },
  { name: "South San Francisco", lat: 37.6547, lng: -122.4077, area: "Peninsula" },
  { name: "Pacifica", lat: 37.6138, lng: -122.4869, area: "Peninsula" },
  { name: "San Bruno", lat: 37.6305, lng: -122.4111, area: "Peninsula" },
  { name: "Millbrae", lat: 37.5985, lng: -122.3872, area: "Peninsula" },
  { name: "Burlingame", lat: 37.5841, lng: -122.3661, area: "Peninsula" },
  { name: "San Mateo", lat: 37.563, lng: -122.3255, area: "Peninsula" },
  { name: "Foster City", lat: 37.5585, lng: -122.2711, area: "Peninsula" },
  { name: "Belmont", lat: 37.5202, lng: -122.2758, area: "Peninsula" },
  { name: "San Carlos", lat: 37.5072, lng: -122.2605, area: "Peninsula" },
  { name: "Redwood City", lat: 37.4852, lng: -122.2364, area: "Peninsula" },
  { name: "Half Moon Bay", lat: 37.4636, lng: -122.4286, area: "Peninsula" },
  { name: "Menlo Park", lat: 37.453, lng: -122.1817, area: "Peninsula" },
  { name: "Woodside", lat: 37.4299, lng: -122.2539, area: "Peninsula" },
  { name: "Palo Alto", lat: 37.4419, lng: -122.143, area: "Peninsula" },
  // South Bay
  { name: "Mountain View", lat: 37.3861, lng: -122.0839, area: "South Bay" },
  { name: "Sunnyvale", lat: 37.3688, lng: -122.0363, area: "South Bay" },
  { name: "Santa Clara", lat: 37.3541, lng: -121.9552, area: "South Bay" },
  { name: "San Jose", lat: 37.3382, lng: -121.8863, area: "South Bay" },
  { name: "Cupertino", lat: 37.323, lng: -122.0322, area: "South Bay" },
  { name: "Los Gatos", lat: 37.2358, lng: -121.9624, area: "South Bay" },
  { name: "Campbell", lat: 37.2872, lng: -121.95, area: "South Bay" },
  { name: "Milpitas", lat: 37.4323, lng: -121.8996, area: "South Bay" },
  // North Bay
  { name: "Sausalito", lat: 37.8591, lng: -122.4853, area: "North Bay" },
  { name: "Mill Valley", lat: 37.906, lng: -122.545, area: "North Bay" },
  { name: "Tiburon", lat: 37.8735, lng: -122.4566, area: "North Bay" },
  { name: "Larkspur", lat: 37.9341, lng: -122.5353, area: "North Bay" },
  { name: "San Rafael", lat: 37.9735, lng: -122.5311, area: "North Bay" },
  { name: "Novato", lat: 38.1074, lng: -122.5697, area: "North Bay" },
  { name: "Petaluma", lat: 38.2324, lng: -122.6367, area: "North Bay" },
  { name: "Napa", lat: 38.2975, lng: -122.2869, area: "North Bay" },
  { name: "Sonoma", lat: 38.2919, lng: -122.458, area: "North Bay" },
  { name: "Santa Rosa", lat: 38.4404, lng: -122.7141, area: "North Bay" },
  { name: "Vallejo", lat: 38.1041, lng: -122.2566, area: "North Bay" },
  { name: "Corte Madera", lat: 37.9255, lng: -122.5275, area: "North Bay" },
  { name: "Muir Beach", lat: 37.8624, lng: -122.5866, area: "North Bay" },
  { name: "Stinson Beach", lat: 37.9005, lng: -122.6444, area: "North Bay" },
  { name: "San Anselmo", lat: 37.9746, lng: -122.5616, area: "North Bay" },
  { name: "Fairfax", lat: 37.9871, lng: -122.5889, area: "North Bay" },
  { name: "Point Reyes", lat: 38.0683, lng: -122.8069, area: "North Bay" },
  { name: "Benicia", lat: 38.0494, lng: -122.1586, area: "North Bay" },
  { name: "Healdsburg", lat: 38.6105, lng: -122.8692, area: "North Bay" },
  { name: "Sebastopol", lat: 38.4021, lng: -122.8239, area: "North Bay" },
  { name: "Martinez", lat: 38.0194, lng: -122.1341, area: "East Bay" },
  { name: "Pleasant Hill", lat: 37.948, lng: -122.0608, area: "East Bay" },
  { name: "San Ramon", lat: 37.7799, lng: -121.978, area: "East Bay" },
  { name: "Union City", lat: 37.5934, lng: -122.0439, area: "East Bay" },
  { name: "Newark", lat: 37.5297, lng: -122.0402, area: "East Bay" },
  { name: "Castro Valley", lat: 37.6941, lng: -122.0864, area: "East Bay" },
  { name: "Moraga", lat: 37.8349, lng: -122.1297, area: "East Bay" },
  { name: "Brisbane", lat: 37.6808, lng: -122.4, area: "Peninsula" },
  { name: "Colma", lat: 37.6769, lng: -122.4597, area: "Peninsula" },
  { name: "Atherton", lat: 37.4613, lng: -122.1977, area: "Peninsula" },
  { name: "Montara", lat: 37.5422, lng: -122.5164, area: "Peninsula" },
  { name: "Pescadero", lat: 37.2552, lng: -122.383, area: "Peninsula" },
  { name: "Los Altos", lat: 37.3852, lng: -122.1141, area: "South Bay" },
  { name: "Saratoga", lat: 37.2638, lng: -122.023, area: "South Bay" },
  { name: "Morgan Hill", lat: 37.1305, lng: -121.6544, area: "South Bay" },
  { name: "Gilroy", lat: 37.0058, lng: -121.5683, area: "South Bay" },
];

const SF_ZIPS: Record<string, string> = {
  "94102": "Civic Center",
  "94103": "SoMa",
  "94104": "Financial District",
  "94105": "SoMa",
  "94107": "Potrero Hill",
  "94108": "Union Square",
  "94109": "Nob Hill",
  "94110": "Mission",
  "94111": "Financial District",
  "94112": "Excelsior",
  "94114": "Castro",
  "94115": "Western Addition",
  "94116": "Outer Sunset",
  "94117": "Haight-Ashbury",
  "94118": "Inner Richmond",
  "94121": "Outer Richmond",
  "94122": "Inner Sunset",
  "94123": "Marina",
  "94124": "Bayview",
  "94127": "Twin Peaks",
  "94129": "Presidio",
  "94130": "Treasure Island",
  "94131": "Glen Park",
  "94132": "Lake Merced",
  "94133": "North Beach",
  "94134": "Excelsior",
  "94158": "Mission Bay",
};

function dist2(aLat: number, aLng: number, b: Place) {
  const dLat = aLat - b.lat;
  const dLng = (aLng - b.lng) * Math.cos((aLat * Math.PI) / 180);
  return dLat * dLat + dLng * dLng;
}

function nearest<T extends Place>(lat: number, lng: number, list: T[]): T {
  let best = list[0];
  let bestD = Infinity;
  for (const p of list) {
    const d = dist2(lat, lng, p);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

function inSF(lat: number, lng: number) {
  return lat > 37.703 && lat < 37.835 && lng > -122.52 && lng < -122.355;
}

export function isBayAreaCoords(lat: number | null | undefined, lng: number | null | undefined): boolean {
  if (typeof lat !== "number" || typeof lng !== "number" || !Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  return lat >= 36.8 && lat <= 38.9 && lng >= -123.5 && lng <= -121.0;
}

/** Fixes sign-flipped Bay Area longitudes (+122 -> -122) and drops out-of-region coordinates. */
export function sanitizeBayAreaCoords(
  lat: number | null | undefined,
  lng: number | null | undefined,
): { lat: number; lng: number } | null {
  if (typeof lat !== "number" || typeof lng !== "number" || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const fixedLng = lng > 121.0 && lng < 123.5 ? -lng : lng;
  return isBayAreaCoords(lat, fixedLng) ? { lat, lng: fixedLng } : null;
}

export type DerivedLocation = { neighborhood: string | null; area: Area | null; city: string | null };

export function deriveLocation(input: {
  lat?: number | null;
  lng?: number | null;
  address?: string | null;
  city?: string | null;
  venue?: string | null;
}): DerivedLocation {
  const coords = sanitizeBayAreaCoords(input.lat, input.lng);
  const text = `${input.address ?? ""} ${input.city ?? ""} ${input.venue ?? ""}`;

  if (coords) {
    const { lat, lng } = coords;
    if (inSF(lat, lng)) {
      return { neighborhood: nearest(lat, lng, SF_NEIGHBORHOODS).name, area: "San Francisco", city: "San Francisco" };
    }
    const c = nearest(lat, lng, CITIES);
    // Only trust if reasonably close (~25km).
    if (dist2(lat, lng, c) < 0.05) return { neighborhood: c.name, area: c.area, city: c.name };
  }

  const zip = /\b(94\d{3})\b/.exec(text)?.[1];
  if (zip && SF_ZIPS[zip]) return { neighborhood: SF_ZIPS[zip], area: "San Francisco", city: "San Francisco" };

  const lower = text.toLowerCase();
  // Check longer names first so "South San Francisco" wins over "San Francisco".
  const sorted = [...CITIES].sort((a, b) => b.name.length - a.name.length);
  for (const c of sorted) {
    if (lower.includes(c.name.toLowerCase())) return { neighborhood: c.name, area: c.area, city: c.name };
  }
  // Named SF neighborhoods ("Japantown - San Francisco", "Mission District").
  const hood = [...SF_NEIGHBORHOODS]
    .sort((a, b) => b.name.length - a.name.length)
    .find((n) => new RegExp(`\\b${n.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(text));
  if (hood && (hood.name.length > 6 || /san francisco|\bsf\b/i.test(text)))
    return { neighborhood: hood.name, area: "San Francisco", city: "San Francisco" };
  if (/\bsan francisco\b|\bsf\b/i.test(text)) return { neighborhood: null, area: "San Francisco", city: "San Francisco" };
  if (/\beast bay\b/i.test(text)) return { neighborhood: null, area: "East Bay", city: null };
  if (/\bsouth bay\b|silicon valley/i.test(text)) return { neighborhood: null, area: "South Bay", city: null };
  if (/\bpeninsula\b/i.test(text)) return { neighborhood: null, area: "Peninsula", city: null };
  if (/\bnorth bay\b|\bmarin\b/i.test(text)) return { neighborhood: null, area: "North Bay", city: null };
  return { neighborhood: null, area: null, city: input.city ?? null };
}

const AREA_CENTERS: Record<Area, { lat: number; lng: number }> = {
  "San Francisco": { lat: 37.7749, lng: -122.4194 },
  "East Bay": { lat: 37.8044, lng: -122.2712 },
  Peninsula: { lat: 37.563, lng: -122.3255 },
  "South Bay": { lat: 37.3382, lng: -121.8863 },
  "North Bay": { lat: 37.9735, lng: -122.5311 },
};

const PLACE_COORDS = new Map<string, { lat: number; lng: number }>();
for (const p of [...SF_NEIGHBORHOODS, ...CITIES]) {
  if (!PLACE_COORDS.has(p.name.toLowerCase())) PLACE_COORDS.set(p.name.toLowerCase(), { lat: p.lat, lng: p.lng });
}

/** Deterministic small offset so events sharing a neighborhood centroid don't stack identically on the map. */
function jitter(seed: string, scale = 0.004): { dLat: number; dLng: number } {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const a = ((h >>> 0) % 1000) / 1000;
  const b = (((h >>> 10) ^ h) >>> 0) % 1000 / 1000;
  const angle = a * Math.PI * 2;
  const radius = Math.sqrt(b) * scale;
  return { dLat: Math.sin(angle) * radius, dLng: Math.cos(angle) * radius * 1.2 };
}

export function approximateCoords(
  neighborhood: string | null | undefined,
  area: string | null | undefined,
  seed: string,
): { lat: number; lng: number } | null {
  const exactPlace = neighborhood ? PLACE_COORDS.get(neighborhood.toLowerCase()) : undefined;
  const base = exactPlace ?? (area && area in AREA_CENTERS ? AREA_CENTERS[area as Area] : undefined);
  if (!base) return null;
  const { dLat, dLng } = jitter(seed, exactPlace ? 0.0035 : 0.012);
  return { lat: Math.round((base.lat + dLat) * 1e5) / 1e5, lng: Math.round((base.lng + dLng) * 1e5) / 1e5 };
}
