import * as cheerio from "cheerio";

export type ParsedBggGame = {
  bggId: number | null;
  title: string;
  year: number | null;
  minPlayers: number | null;
  maxPlayers: number | null;
  playingTime: number | null;
  rating: number | null;
  thumbnailUrl: string | null;
  url: string | null;
  source: "bgg" | "csv";
};

export function isBggApiEnabled() {
  return Boolean(process.env.BGG_API_TOKEN);
}

const BGG_BASE = "https://boardgamegeek.com/xmlapi2";

function toInt(v: string | undefined | null): number | null {
  if (!v) return null;
  const n = Number.parseInt(v.trim(), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function toFloat(v: string | undefined | null): number | null {
  if (!v) return null;
  const n = Number.parseFloat(v.trim());
  return Number.isFinite(n) && n > 0 ? Math.round(n * 10) / 10 : null;
}

export function parseGeeklistId(input: string): string | null {
  const s = input.trim();
  if (/^\d+$/.test(s)) return s;
  const m = /geeklist\/(\d+)/i.exec(s);
  return m ? m[1] : null;
}

async function fetchBggXml(pathAndQuery: string): Promise<string> {
  const token = process.env.BGG_API_TOKEN;
  if (!token) {
    throw new Error("BoardGameGeek API token isn't configured on this server yet. Use the BGG CSV upload tab instead!");
  }
  const url = `${BGG_BASE}${pathAndQuery}`;
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/xml",
        "User-Agent": "KickitHangoutPlanner/1.0",
      },
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
    if (res.status === 202) {
      // BGG queues collection generation asynchronously; wait briefly and retry.
      await new Promise((r) => setTimeout(r, 1500 + attempt * 500));
      continue;
    }
    if (res.status === 401 || res.status === 403) {
      throw new Error("BoardGameGeek rejected the API token (401). Check BGG_API_TOKEN or use CSV upload.");
    }
    if (res.status === 404) {
      throw new Error("Couldn't find that BoardGameGeek user or GeekList.");
    }
    if (res.status === 429) {
      throw new Error("BoardGameGeek is rate-limiting right now. Wait a few seconds and try again.");
    }
    if (!res.ok) {
      throw new Error(`BoardGameGeek returned ${res.status}. Try again or use CSV upload.`);
    }
    const text = await res.text();
    if (/<message>\s*Your request for this collection has been accepted/i.test(text)) {
      await new Promise((r) => setTimeout(r, 1500 + attempt * 500));
      continue;
    }
    return text;
  }
  throw new Error("BoardGameGeek is still preparing that list. Click Import again in a few seconds.");
}

export function parseBggCollectionXml(xml: string): ParsedBggGame[] {
  const $ = cheerio.load(xml, { xmlMode: true });
  const errMsg = $("errors > error > message").first().text().trim();
  if (errMsg) throw new Error(`BoardGameGeek: ${errMsg}`);

  const out: ParsedBggGame[] = [];
  const seen = new Set<number>();
  $("items > item").each((_, el) => {
    const $el = $(el);
    const bggId = toInt($el.attr("objectid"));
    const title = $el.find("name").first().text().trim();
    if (!title || (bggId && seen.has(bggId))) return;
    if (bggId) seen.add(bggId);

    const $stats = $el.find("stats").first();
    const minPlayers = toInt($stats.attr("minplayers"));
    const maxPlayers = toInt($stats.attr("maxplayers"));
    const playingTime = toInt($stats.attr("playingtime")) ?? toInt($stats.attr("maxplaytime"));
    const rating = toFloat($stats.find("rating > average").attr("value"));
    const year = toInt($el.find("yearpublished").first().text());
    const thumb = $el.find("thumbnail").first().text().trim() || null;

    out.push({
      bggId,
      title: title.slice(0, 120),
      year,
      minPlayers,
      maxPlayers,
      playingTime,
      rating,
      thumbnailUrl: thumb,
      url: bggId ? `https://boardgamegeek.com/boardgame/${bggId}` : null,
      source: "bgg",
    });
  });
  return out;
}

export function parseBggGeeklistXml(xml: string): { bggId: number; title: string }[] {
  const $ = cheerio.load(xml, { xmlMode: true });
  const seen = new Set<number>();
  const out: { bggId: number; title: string }[] = [];
  $("geeklist > item").each((_, el) => {
    const $el = $(el);
    const subtype = $el.attr("subtype");
    if (subtype && subtype !== "boardgame") return;
    const bggId = toInt($el.attr("objectid"));
    const title = ($el.attr("objectname") ?? "").trim();
    if (!bggId || !title || seen.has(bggId)) return;
    seen.add(bggId);
    out.push({ bggId, title: title.slice(0, 120) });
  });
  return out;
}

export function parseBggThingsXml(xml: string): Map<number, ParsedBggGame> {
  const $ = cheerio.load(xml, { xmlMode: true });
  const map = new Map<number, ParsedBggGame>();
  $("items > item").each((_, el) => {
    const $el = $(el);
    const bggId = toInt($el.attr("id"));
    const title = ($el.find('name[type="primary"]').first().attr("value") ?? $el.find("name").first().attr("value") ?? "").trim();
    if (!bggId || !title) return;
    map.set(bggId, {
      bggId,
      title: title.slice(0, 120),
      year: toInt($el.find("yearpublished").attr("value")),
      minPlayers: toInt($el.find("minplayers").attr("value")),
      maxPlayers: toInt($el.find("maxplayers").attr("value")),
      playingTime: toInt($el.find("playingtime").attr("value")) ?? toInt($el.find("maxplaytime").attr("value")),
      rating: toFloat($el.find("statistics > ratings > average").attr("value")),
      thumbnailUrl: $el.find("thumbnail").first().text().trim() || null,
      url: `https://boardgamegeek.com/boardgame/${bggId}`,
      source: "bgg",
    });
  });
  return map;
}

export async function fetchBggCollection(username: string, ownedOnly = true): Promise<ParsedBggGame[]> {
  const qs = new URLSearchParams({
    username: username.trim(),
    stats: "1",
    excludesubtype: "boardgameexpansion",
  });
  if (ownedOnly) qs.set("own", "1");
  const xml = await fetchBggXml(`/collection?${qs}`);
  return parseBggCollectionXml(xml);
}

export async function fetchBggGeeklist(input: string): Promise<ParsedBggGame[]> {
  const id = parseGeeklistId(input);
  if (!id) throw new Error("Paste a BoardGameGeek GeekList URL or numeric ID (e.g. 123456).");
  const xml = await fetchBggXml(`/geeklist/${id}`);
  const items = parseBggGeeklistXml(xml).slice(0, 100);
  if (!items.length) return [];

  // Enrich with player counts, play time, and thumbnails via /thing (20 IDs per request).
  const details = new Map<number, ParsedBggGame>();
  for (let i = 0; i < items.length; i += 20) {
    const batch = items.slice(i, i + 20).map((x) => x.bggId).join(",");
    try {
      const thingXml = await fetchBggXml(`/thing?id=${batch}&stats=1`);
      for (const [k, v] of parseBggThingsXml(thingXml)) details.set(k, v);
    } catch {
      // If enrichment fails, we still have the titles and links.
    }
  }

  return items.map(
    (it) =>
      details.get(it.bggId) ?? {
        bggId: it.bggId,
        title: it.title,
        year: null,
        minPlayers: null,
        maxPlayers: null,
        playingTime: null,
        rating: null,
        thumbnailUrl: null,
        url: `https://boardgamegeek.com/boardgame/${it.bggId}`,
        source: "bgg",
      },
  );
}

// ---------------------------------------------------------------------------
// BGG CSV export parser (works with zero API token)
// ---------------------------------------------------------------------------

function parseCsvRows(text: string): string[][] {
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

export function parseBggCsv(csv: string, ownedOnly = true): ParsedBggGame[] {
  const rows = parseCsvRows(csv);
  if (rows.length < 2) return [];
  const header = rows[0].map((h) => h.trim().toLowerCase().replace(/[^a-z0-9]/g, ""));
  const col = (...names: string[]) => {
    for (const n of names) {
      const i = header.indexOf(n);
      if (i >= 0) return i;
    }
    return -1;
  };

  const iName = col("objectname", "name", "title", "game");
  if (iName < 0) {
    throw new Error('Couldn\'t find a game title column (expected BGG export with "objectname" or a "title" column).');
  }
  const iId = col("objectid", "bggid", "id");
  const iYear = col("yearpublished", "year");
  const iMin = col("minplayers", "minp");
  const iMax = col("maxplayers", "maxp");
  const iTime = col("playingtime", "maxplaytime", "playtime");
  const iAvg = col("average", "rating");
  const iOwn = col("own");
  const iType = col("itemtype");

  const out: ParsedBggGame[] = [];
  const seen = new Set<string>();
  for (let r = 1; r < rows.length; r++) {
    const cells = rows[r];
    if (iType >= 0 && cells[iType]?.trim().toLowerCase() === "expansion") continue;
    if (ownedOnly && iOwn >= 0 && cells[iOwn]?.trim() !== "1" && cells[iOwn]?.trim().toLowerCase() !== "true") continue;
    const title = cells[iName]?.trim();
    if (!title) continue;
    const bggId = iId >= 0 ? toInt(cells[iId]) : null;
    const key = bggId ? `id:${bggId}` : `t:${title.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);

    out.push({
      bggId,
      title: title.slice(0, 120),
      year: iYear >= 0 ? toInt(cells[iYear]) : null,
      minPlayers: iMin >= 0 ? toInt(cells[iMin]) : null,
      maxPlayers: iMax >= 0 ? toInt(cells[iMax]) : null,
      playingTime: iTime >= 0 ? toInt(cells[iTime]) : null,
      rating: iAvg >= 0 ? toFloat(cells[iAvg]) : null,
      thumbnailUrl: null,
      url: bggId ? `https://boardgamegeek.com/boardgame/${bggId}` : null,
      source: "csv",
    });
  }
  return out;
}
