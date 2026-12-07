import "server-only";
import { checkQuota, getCached, incrementMonthlyUsage, setCached } from "@/lib/api-cache";
import {
  findBayAreaTheater,
  parseSerpApiShowtimes,
  type MovieItem,
  type SerpShowtimeEntry,
  type ShowtimeSlot,
} from "@/lib/movies-shared";

export * from "@/lib/movies-shared";

export function isTmdbEnabled(): boolean {
  return Boolean(process.env.TMDB_API_KEY?.trim());
}

export function isSerpApiEnabled(): boolean {
  return Boolean(process.env.SERPAPI_API_KEY?.trim());
}

export function getSerpApiMonthlyLimit(): number {
  const parsed = Number.parseInt(process.env.SERPAPI_MONTHLY_LIMIT ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 90;
}

const TMDB_BASE = "https://api.themoviedb.org/3";
const TMDB_IMG = "https://image.tmdb.org/t/p/w342";

async function fetchTmdb<T>(pathAndQuery: string): Promise<T> {
  const key = process.env.TMDB_API_KEY?.trim();
  if (!key) throw new Error("TMDB_API_KEY is not configured");

  const isJwt = key.includes(".");
  const sep = pathAndQuery.includes("?") ? "&" : "?";
  const url = isJwt ? `${TMDB_BASE}${pathAndQuery}` : `${TMDB_BASE}${pathAndQuery}${sep}api_key=${encodeURIComponent(key)}`;
  const headers: Record<string, string> = { Accept: "application/json" };
  if (isJwt) headers.Authorization = `Bearer ${key}`;

  const res = await fetch(url, { headers, signal: AbortSignal.timeout(12_000), cache: "no-store" });
  if (!res.ok) throw new Error(`TMDB returned ${res.status}`);
  return (await res.json()) as T;
}

type TmdbMovieRaw = {
  id: number;
  title?: string;
  overview?: string;
  poster_path?: string | null;
  release_date?: string | null;
  vote_average?: number | null;
  runtime?: number | null;
};

function mapTmdbMovie(m: TmdbMovieRaw, runtimeOverride?: number | null): MovieItem {
  const releaseDate = m.release_date || null;
  const year = releaseDate && /^\d{4}/.test(releaseDate) ? Number(releaseDate.slice(0, 4)) : null;
  const rating = m.vote_average && m.vote_average > 0 ? Math.round(m.vote_average * 10) / 10 : null;
  return {
    tmdbId: m.id,
    title: (m.title ?? "Untitled").trim(),
    overview: m.overview?.trim() || null,
    posterUrl: m.poster_path ? `${TMDB_IMG}${m.poster_path}` : null,
    releaseDate,
    year,
    rating,
    runtimeMin: runtimeOverride ?? (m.runtime && m.runtime > 0 ? m.runtime : null),
    url: `https://www.themoviedb.org/movie/${m.id}`,
  };
}

export async function getNowPlayingMovies(): Promise<{ configured: boolean; cached: boolean; movies: MovieItem[] }> {
  if (!isTmdbEnabled()) {
    return { configured: false, cached: false, movies: [] };
  }
  const cacheKey = "tmdb:now_playing:US:v1";
  const cached = await getCached<MovieItem[]>(cacheKey);
  if (cached) return { configured: true, cached: true, movies: cached };

  const data = await fetchTmdb<{ results?: TmdbMovieRaw[] }>("/movie/now_playing?language=en-US&region=US&page=1");
  const top = (data.results ?? []).slice(0, 18);

  const enriched = await Promise.all(
    top.map(async (m) => {
      try {
        const detail = await fetchTmdb<TmdbMovieRaw>(`/movie/${m.id}?language=en-US`);
        return mapTmdbMovie(m, detail.runtime ?? null);
      } catch {
        return mapTmdbMovie(m, null);
      }
    }),
  );

  await setCached(cacheKey, "tmdb", enriched, 6 * 3600);
  return { configured: true, cached: false, movies: enriched };
}

export async function searchTmdbMovies(query: string): Promise<{ configured: boolean; cached: boolean; movies: MovieItem[] }> {
  if (!isTmdbEnabled()) {
    return { configured: false, cached: false, movies: [] };
  }
  const q = query.trim();
  if (!q) return { configured: true, cached: false, movies: [] };

  const cacheKey = `tmdb:search:${q.toLowerCase()}:v1`;
  const cached = await getCached<MovieItem[]>(cacheKey);
  if (cached) return { configured: true, cached: true, movies: cached };

  const data = await fetchTmdb<{ results?: TmdbMovieRaw[] }>(
    `/search/movie?language=en-US&include_adult=false&region=US&query=${encodeURIComponent(q)}`,
  );
  const top = (data.results ?? []).slice(0, 10);
  const enriched = await Promise.all(
    top.map(async (m) => {
      try {
        const detail = await fetchTmdb<TmdbMovieRaw>(`/movie/${m.id}?language=en-US`);
        return mapTmdbMovie(m, detail.runtime ?? null);
      } catch {
        return mapTmdbMovie(m, null);
      }
    }),
  );

  await setCached(cacheKey, "tmdb", enriched, 6 * 3600);
  return { configured: true, cached: false, movies: enriched };
}

export async function getShowtimes(params: {
  theater?: string;
  movie?: string;
  date: string;
}): Promise<{
  configured: boolean;
  cached: boolean;
  quotaExceeded: boolean;
  usage?: { used: number; limit: number };
  showtimes: ShowtimeSlot[];
}> {
  if (!isSerpApiEnabled()) {
    return { configured: false, cached: false, quotaExceeded: false, showtimes: [] };
  }

  const theater = params.theater?.trim() || "";
  const movie = params.movie?.trim() || "";
  if (!theater && !movie) {
    return { configured: true, cached: false, quotaExceeded: false, showtimes: [] };
  }

  // Cache the full multi-day SerpApi payload per (movie, theater) for 24 hours so
  // switching between Friday/Saturday/Sunday uses only 1 SerpApi call total.
  const cacheKey = `serpapi:showtimes:v2:${movie.toLowerCase()}|${theater.toLowerCase()}`;
  const limit = getSerpApiMonthlyLimit();
  const quota = await checkQuota("serpapi", limit);

  const cachedEntries = await getCached<SerpShowtimeEntry[]>(cacheKey);
  if (cachedEntries) {
    const slots = parseSerpApiShowtimes(
      { showtimes: cachedEntries },
      { targetDate: params.date, fallbackMovie: movie || undefined, fallbackTheater: theater || undefined },
    );
    return { configured: true, cached: true, quotaExceeded: false, usage: { used: quota.used, limit }, showtimes: slots };
  }

  // If searching for a specific movie at a theater whose full schedule is already cached, reuse it (0 API calls).
  if (movie && theater) {
    const theaterEntries = await getCached<SerpShowtimeEntry[]>(`serpapi:showtimes:v2:|${theater.toLowerCase()}`);
    if (theaterEntries) {
      const needle = movie.toLowerCase();
      const slots = parseSerpApiShowtimes(
        { showtimes: theaterEntries },
        { targetDate: params.date, fallbackTheater: theater },
      ).filter((s) => s.movieTitle.toLowerCase().includes(needle));
      if (slots.length) {
        return { configured: true, cached: true, quotaExceeded: false, usage: { used: quota.used, limit }, showtimes: slots };
      }
    }
  }

  if (!quota.allowed) {
    return {
      configured: true,
      cached: false,
      quotaExceeded: true,
      usage: { used: quota.used, limit },
      showtimes: [],
    };
  }

  const queryParts = [movie, theater, "showtimes"].filter(Boolean);
  const theaterInfo = theater ? findBayAreaTheater(theater) : null;
  const location = theaterInfo ? `${theaterInfo.city}, California, United States` : "San Francisco, California, United States";

  const qs = new URLSearchParams({
    engine: "google",
    q: queryParts.join(" "),
    location,
    hl: "en",
    gl: "us",
    api_key: process.env.SERPAPI_API_KEY!.trim(),
  });

  const res = await fetch(`https://serpapi.com/search.json?${qs}`, {
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`SerpApi returned ${res.status}`);
  }
  const used = await incrementMonthlyUsage("serpapi");
  const json = (await res.json()) as { showtimes?: SerpShowtimeEntry[]; error?: string };
  if (json.error) {
    throw new Error(`SerpApi: ${json.error}`);
  }

  const rawEntries = json.showtimes ?? [];
  await setCached(cacheKey, "serpapi", rawEntries, 24 * 3600);

  const slots = parseSerpApiShowtimes(
    { showtimes: rawEntries },
    { targetDate: params.date, fallbackMovie: movie || undefined, fallbackTheater: theater || undefined },
  );
  return { configured: true, cached: false, quotaExceeded: false, usage: { used, limit }, showtimes: slots };
}
