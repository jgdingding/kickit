export type RestaurantCsvMapping = {
  name: number;
  listType?: number;
  rating?: number;
  cuisine?: number;
  neighborhood?: number;
  city?: number;
  address?: number;
  priceTier?: number;
  notes?: number;
  url?: number;
};

export type ParsedRestaurant = {
  name: string;
  cuisine: string | null;
  neighborhood: string | null;
  city: string | null;
  address: string | null;
  priceTier: "$" | "$$" | "$$$" | "$$$$" | null;
  rating: number | null;
  listType: "been" | "want_to_try";
  notes: string | null;
  url: string | null;
};

export type CsvInspection = {
  headers: string[];
  rowCount: number;
  sampleRows: string[][];
  autoMapping: RestaurantCsvMapping;
};

export type PlaceSearchResult = {
  placeId: string;
  name: string;
  cuisine: string | null;
  rating: number | null;
  reviewCount: number | null;
  priceTier: "$" | "$$" | "$$$" | "$$$$" | null;
  address: string | null;
  neighborhood: string | null;
  url: string | null;
  summary: string | null;
  lat: number | null;
  lng: number | null;
};

export const CUISINE_CHIPS = [
  "Japanese",
  "Italian",
  "Mexican",
  "Chinese / Dim Sum",
  "Thai",
  "Korean",
  "Mediterranean",
  "Indian",
  "Vietnamese",
  "American",
  "Brunch",
  "Cocktail bar",
] as const;

export const DINING_LOCATIONS = [
  { label: "San Francisco", lat: 37.7749, lng: -122.4194 },
  { label: "Mission", lat: 37.7599, lng: -122.4148 },
  { label: "North Beach", lat: 37.8005, lng: -122.4091 },
  { label: "Hayes Valley", lat: 37.7764, lng: -122.4245 },
  { label: "SoMa", lat: 37.7785, lng: -122.4056 },
  { label: "Marina / Cow Hollow", lat: 37.7999, lng: -122.4368 },
  { label: "Inner Sunset / Richmond", lat: 37.7684, lng: -122.4658 },
  { label: "Oakland", lat: 37.8044, lng: -122.2712 },
  { label: "Berkeley", lat: 37.8715, lng: -122.273 },
  { label: "Peninsula", lat: 37.563, lng: -122.3255 },
  { label: "South Bay", lat: 37.3861, lng: -122.0839 },
] as const;

export function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const s = text.replace(/^\uFEFF/, "");

  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inQuotes) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
      continue;
    }
    if (c === '"') inQuotes = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(field);
      if (row.some((cell) => cell.trim() !== "")) rows.push(row);
      row = [];
      field = "";
    } else {
      field += c;
    }
  }
  row.push(field);
  if (row.some((cell) => cell.trim() !== "")) rows.push(row);
  return rows;
}

function normHeader(h: string): string {
  return h.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}

function findColumn(headers: string[], exact: string[], partial: string[] = []): number {
  const normed = headers.map(normHeader);
  for (const key of exact) {
    const idx = normed.indexOf(key);
    if (idx >= 0) return idx;
  }
  for (const sub of partial) {
    const idx = normed.findIndex((h) => h.includes(sub));
    if (idx >= 0) return idx;
  }
  return -1;
}

export function detectRestaurantMapping(headers: string[]): RestaurantCsvMapping {
  const name = findColumn(
    headers,
    ["name", "restaurant", "restaurantname", "place", "placename", "spot", "venue", "title"],
    ["restaurant", "name", "place"],
  );
  return {
    name: name >= 0 ? name : 0,
    listType: findColumn(headers, ["list", "listtype", "status", "bucket", "type", "category", "saved", "bookmark"], ["want", "been", "list", "status"]),
    rating: findColumn(headers, ["score", "beliscore", "rating", "myrating", "rankscore", "stars"], ["score", "rating"]),
    cuisine: findColumn(headers, ["cuisine", "cuisines", "foodtype", "tags", "tag", "food"], ["cuisine"]),
    neighborhood: findColumn(headers, ["neighborhood", "neighbourhood", "district", "area", "location"], ["neighbor", "area"]),
    city: findColumn(headers, ["city", "town", "metro"], ["city"]),
    address: findColumn(headers, ["address", "streetaddress", "fulladdress"], ["address"]),
    priceTier: findColumn(headers, ["price", "pricetier", "pricelevel", "cost", "dollars"], ["price"]),
    notes: findColumn(headers, ["notes", "note", "review", "comment", "comments", "description", "dishes"], ["note", "review", "comment"]),
    url: findColumn(headers, ["url", "link", "website", "googlemaps", "mapsurl", "beliurl"], ["url", "link", "http"]),
  };
}

export function inspectRestaurantCsv(csv: string): CsvInspection {
  const rows = parseCsvRows(csv);
  if (rows.length === 0) {
    return { headers: [], rowCount: 0, sampleRows: [], autoMapping: { name: 0 } };
  }
  const headers = rows[0].map((h) => h.trim());
  const dataRows = rows.slice(1);
  return {
    headers,
    rowCount: dataRows.length,
    sampleRows: dataRows.slice(0, 6),
    autoMapping: detectRestaurantMapping(headers),
  };
}

export function normalizePriceTier(raw: string | undefined | null): "$" | "$$" | "$$$" | "$$$$" | null {
  if (!raw) return null;
  const s = raw.trim();
  if (/^\${1,4}$/.test(s)) return s as "$" | "$$" | "$$$" | "$$$$";
  const dollars = s.match(/\$+/);
  if (dollars) {
    const len = Math.min(4, Math.max(1, dollars[0].length));
    return "$".repeat(len) as "$" | "$$" | "$$$" | "$$$$";
  }
  const n = Number.parseInt(s, 10);
  if (n >= 1 && n <= 4) return "$".repeat(n) as "$" | "$$" | "$$$" | "$$$$";
  const low = s.toLowerCase();
  if (low === "inexpensive" || low === "cheap" || low === "price_level_inexpensive") return "$";
  if (low === "moderate" || low === "price_level_moderate") return "$$";
  if (low === "expensive" || low === "price_level_expensive") return "$$$";
  if (low === "very expensive" || low === "price_level_very_expensive") return "$$$$";
  return null;
}

export function normalizeListType(
  raw: string | undefined | null,
  fallback: "been" | "want_to_try" = "been",
): "been" | "want_to_try" {
  if (!raw || !raw.trim()) return fallback;
  const s = raw.trim().toLowerCase();
  if (/(want|bookmark|wish|to\s*try|save|bucket|plan|queue)/.test(s)) return "want_to_try";
  if (/(been|visited|ranked|tried|ate|done)/.test(s)) return "been";
  return fallback;
}

function parseRating(raw: string | undefined | null): number | null {
  if (!raw) return null;
  const m = /(\d+(?:\.\d+)?)/.exec(raw.trim());
  if (!m) return null;
  const n = Number.parseFloat(m[1]);
  if (!Number.isFinite(n) || n < 0 || n > 10) return null;
  return Math.round(n * 10) / 10;
}

function cleanUrl(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const s = raw.trim();
  return /^https?:\/\//i.test(s) ? s.slice(0, 500) : null;
}

export function parseRestaurantCsv(
  csv: string,
  opts: { mapping?: RestaurantCsvMapping; defaultListType?: "been" | "want_to_try" } = {},
): ParsedRestaurant[] {
  const rows = parseCsvRows(csv);
  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim());
  const map = opts.mapping ?? detectRestaurantMapping(headers);
  const fallbackList = opts.defaultListType ?? "been";

  const cell = (r: string[], idx?: number) => (idx != null && idx >= 0 ? (r[idx] ?? "").trim() : "");
  const out: ParsedRestaurant[] = [];
  const seen = new Set<string>();

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const name = cell(r, map.name);
    if (!name) continue;

    const neighborhood = cell(r, map.neighborhood) || null;
    const city = cell(r, map.city) || null;
    const listType = normalizeListType(cell(r, map.listType), fallbackList);
    const dedupeKey = `${name.toLowerCase()}|${(neighborhood ?? city ?? "").toLowerCase()}|${listType}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    out.push({
      name: name.slice(0, 140),
      cuisine: cell(r, map.cuisine).slice(0, 80) || null,
      neighborhood: neighborhood?.slice(0, 80) || null,
      city: city?.slice(0, 80) || null,
      address: cell(r, map.address).slice(0, 240) || null,
      priceTier: normalizePriceTier(cell(r, map.priceTier)),
      rating: parseRating(cell(r, map.rating)),
      listType,
      notes: cell(r, map.notes).slice(0, 500) || null,
      url: cleanUrl(cell(r, map.url)),
    });
  }

  return out;
}

export type GooglePlaceRaw = {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  shortFormattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
  rating?: number;
  userRatingCount?: number;
  priceLevel?: string;
  primaryTypeDisplayName?: { text?: string };
  googleMapsUri?: string;
  editorialSummary?: { text?: string };
};

export function normalizeGooglePlace(p: GooglePlaceRaw): PlaceSearchResult | null {
  const name = p.displayName?.text?.trim();
  const id = p.id?.trim();
  if (!name || !id) return null;
  const shortAddr = p.shortFormattedAddress?.trim() || p.formattedAddress?.trim() || null;
  const parts = (p.shortFormattedAddress ?? p.formattedAddress ?? "").split(",").map((s) => s.trim());
  const neighborhood = parts.length >= 2 ? parts[1] : null;
  return {
    placeId: id,
    name,
    cuisine: p.primaryTypeDisplayName?.text?.trim() || null,
    rating: typeof p.rating === "number" ? Math.round(p.rating * 10) / 10 : null,
    reviewCount: typeof p.userRatingCount === "number" ? p.userRatingCount : null,
    priceTier: normalizePriceTier(p.priceLevel),
    address: shortAddr,
    neighborhood,
    url: p.googleMapsUri || null,
    summary: p.editorialSummary?.text?.trim() || null,
    lat: typeof p.location?.latitude === "number" ? p.location.latitude : null,
    lng: typeof p.location?.longitude === "number" ? p.location.longitude : null,
  };
}

function approxMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dLat = (lat2 - lat1) * 111_320;
  const dLng = (lng2 - lng1) * 111_320 * Math.cos(((lat1 + lat2) / 2) * (Math.PI / 180));
  return Math.hypot(dLat, dLng);
}

function normPlaceName(s: string): string {
  return s
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function isMatchingPlace(
  targetName: string,
  targetLat: number | null,
  targetLng: number | null,
  cand: Pick<PlaceSearchResult, "name" | "lat" | "lng">,
): boolean {
  const a = normPlaceName(targetName);
  const b = normPlaceName(cand.name);
  if (!a || !b) return false;

  const aTokens = a.split(" ").filter((t) => t.length >= 2);
  const bTokens = new Set(b.split(" ").filter((t) => t.length >= 2));
  const overlap = aTokens.filter((t) => bTokens.has(t)).length;
  const nameMatches = a === b || a.includes(b) || b.includes(a) || (aTokens.length > 0 && overlap / aTokens.length >= 0.5);

  if (targetLat != null && targetLng != null && cand.lat != null && cand.lng != null) {
    const dist = approxMeters(targetLat, targetLng, cand.lat, cand.lng);
    return nameMatches && dist <= 350;
  }
  return nameMatches;
}
