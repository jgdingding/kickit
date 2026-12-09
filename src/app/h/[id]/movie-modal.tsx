"use client";

import clsx from "clsx";
import { Check, Clock, ExternalLink, Film, Info, Plus, Search, Sparkles, Star, Ticket, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import useSWR from "swr";
import { Badge, Button, Chip, Field, Input, Modal, Select, useToast } from "@/components/ui";
import { api, fetcher } from "@/lib/client";
import {
  addMinutesToTime,
  BAY_AREA_THEATERS,
  fandangoShowtimesUrl,
  findBayAreaTheater,
  googleShowtimesUrl,
  resolveTheaterZip,
  type MovieItem,
} from "@/lib/movies-shared";
import { dateRange, formatDate, formatTime } from "@/lib/time";
import type { HangoutDTO, OptionDTO, UnfurlResult } from "@/lib/types";
import type { OptionActions } from "./what-tab";

type NowPlayingRes = {
  configured: boolean;
  cached: boolean;
  movies: MovieItem[];
};

const THEATER_AREAS = ["San Francisco", "East Bay", "Peninsula", "South Bay", "North Bay"] as const;

const QUICK_SHOWTIMES = [
  { value: "16:30", label: "4:30 PM" },
  { value: "18:30", label: "6:30 PM" },
  { value: "19:00", label: "7:00 PM" },
  { value: "19:30", label: "7:30 PM" },
  { value: "20:00", label: "8:00 PM" },
  { value: "21:00", label: "9:00 PM" },
] as const;

export function PreferredTheatersModal({
  open,
  onClose,
  selected,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  selected: string[];
  onSave: (theaters: string[]) => void;
}) {
  const [draft, setDraft] = useState<string[]>(selected);
  const [custom, setCustom] = useState("");

  const toggle = (name: string) =>
    setDraft((prev) => (prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]));

  const addCustom = () => {
    const trimmed = custom.trim();
    if (!trimmed) return;
    if (!draft.includes(trimmed)) setDraft((prev) => [...prev, trimmed]);
    setCustom("");
  };

  const customOnes = draft.filter((t) => !BAY_AREA_THEATERS.some((b) => b.name === t));

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Preferred theaters"
      footer={
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-ink-500">
            {draft.length ? `${draft.length} theater${draft.length === 1 ? "" : "s"} selected` : "Pick any theaters you'd go to"}
          </span>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                onSave(draft);
                onClose();
              }}
            >
              Save theaters
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-ink-600">
          Pick the Bay Area theaters your group is down to go to. We&apos;ll highlight them first when checking showtimes.
        </p>

        {THEATER_AREAS.map((area) => {
          const list = BAY_AREA_THEATERS.filter((t) => t.area === area);
          return (
            <div key={area}>
              <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-ink-500">{area}</h3>
              <div className="flex flex-wrap gap-1.5">
                {list.map((t) => (
                  <Chip
                    key={t.id}
                    active={draft.includes(t.name)}
                    onClick={() => toggle(t.name)}
                    className="h-8 text-xs"
                  >
                    {t.name}
                    <span className="text-[10px] opacity-60">· {t.neighborhood}</span>
                  </Chip>
                ))}
              </div>
            </div>
          );
        })}

        {customOnes.length > 0 && (
          <div>
            <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-ink-500">Custom</h3>
            <div className="flex flex-wrap gap-1.5">
              {customOnes.map((name) => (
                <Chip key={name} active onClick={() => toggle(name)} className="h-8 text-xs">
                  {name}
                </Chip>
              ))}
            </div>
          </div>
        )}

        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            addCustom();
          }}
        >
          <Input
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            placeholder="Add another theater name…"
            maxLength={120}
          />
          <Button type="submit" variant="secondary" disabled={!custom.trim()}>
            <Plus className="size-4" /> Add
          </Button>
        </form>
      </div>
    </Modal>
  );
}

export function AddMovieModal({
  open,
  onClose,
  data,
  actions,
}: {
  open: boolean;
  onClose: () => void;
  data: HangoutDTO;
  actions: OptionActions;
}) {
  const toast = useToast();
  const h = data.hangout;
  const days = useMemo(() => dateRange(h.startDate, h.endDate), [h.startDate, h.endDate]);
  const [tab, setTab] = useState<"movies" | "showtime">(data.features.tmdbEnabled ? "movies" : "showtime");
  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<MovieItem[] | null>(null);
  const [searching, setSearching] = useState(false);

  // Showtime & add form state (pre-filled when clicking "+ Add showtime" on a TMDB movie card)
  const [selectedMovie, setSelectedMovie] = useState<MovieItem | null>(null);
  const [mTitle, setMTitle] = useState("");
  const [mTheater, setMTheater] = useState(h.preferredTheaters[0] ?? "");
  const [mDate, setMDate] = useState(days[0] ?? h.startDate);
  const [mStart, setMStart] = useState("19:30");
  const [mRuntime, setMRuntime] = useState("120");
  const [runtimeSource, setRuntimeSource] = useState<"default" | "tmdb" | "manual">("default");
  const [mFormat, setMFormat] = useState("Standard");
  const [mUrl, setMUrl] = useState("");
  const [mIncludeTime, setMIncludeTime] = useState(true);
  const [fetchingLink, setFetchingLink] = useState(false);
  const [fetchNote, setFetchNote] = useState<string | null>(null);
  const [fetchedImageUrl, setFetchedImageUrl] = useState<string | null>(null);
  const [fetchedDescription, setFetchedDescription] = useState<string | null>(null);
  const [fetchedTmdb, setFetchedTmdb] = useState<{
    tmdbId: number | null;
    rating: number | null;
    year: number | null;
  } | null>(null);

  const { data: nowPlaying, isLoading: loadingNowPlaying } = useSWR<NowPlayingRes>(
    open ? "/api/movies/now-playing" : null,
    fetcher,
    { revalidateOnFocus: false },
  );

  // Auto-populate runtime (and poster/metadata) from TMDB as the user types a movie title.
  useEffect(() => {
    if (!open || tab !== "showtime" || runtimeSource === "manual" || selectedMovie) return;
    const trimmed = mTitle.trim();
    if (trimmed.length < 3) return;
    const norm = trimmed.toLowerCase();
    let cancelled = false;

    const timer = setTimeout(() => {
      const localMatch = (nowPlaying?.movies ?? []).find((m) => m.title.toLowerCase() === norm);
      if (localMatch) {
        if (localMatch.runtimeMin) {
          setMRuntime(String(localMatch.runtimeMin));
          setRuntimeSource("tmdb");
        }
        setSelectedMovie(localMatch);
        return;
      }

      if (!data.features.tmdbEnabled) return;
      void api<{ movies: MovieItem[] }>("GET", `/api/movies/search?q=${encodeURIComponent(trimmed)}`)
        .then((res) => {
          if (cancelled) return;
          const top =
            res.movies.find((m) => m.title.toLowerCase() === norm) ??
            res.movies.find((m) => m.runtimeMin && m.title.toLowerCase().includes(norm)) ??
            null;
          if (top?.runtimeMin) {
            setMRuntime(String(top.runtimeMin));
            setRuntimeSource("tmdb");
            setSelectedMovie(top);
          }
        })
        .catch(() => {});
    }, 550);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, tab, mTitle, runtimeSource, selectedMovie, nowPlaying?.movies, data.features.tmdbEnabled]);

  const meId = data.me!.id;
  const isHost = data.me!.isHost;
  const canRemove = (o: OptionDTO) => o.addedBy === meId || isHost;

  const existingMovieOnly = useMemo(() => {
    const map = new Map<string, OptionDTO>();
    for (const o of data.options) {
      if (o.module === "movies" && !o.startTime) map.set(o.title.toLowerCase(), o);
    }
    return map;
  }, [data.options]);

  const addedShowtimesForCurrentTitle = useMemo(() => {
    const needle = mTitle.trim().toLowerCase();
    if (!needle) return [];
    return data.options.filter(
      (o) =>
        o.module === "movies" &&
        Boolean(o.startTime) &&
        (o.title.toLowerCase() === needle || o.title.toLowerCase().startsWith(`${needle} (`)),
    );
  }, [data.options, mTitle]);

  const runSearch = async () => {
    const q = query.trim();
    if (!q) {
      setSearchResults(null);
      return;
    }
    setSearching(true);
    try {
      const res = await api<{ movies: MovieItem[] }>("GET", `/api/movies/search?q=${encodeURIComponent(q)}`);
      setSearchResults(res.movies);
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setSearching(false);
    }
  };

  const toggleMovieOption = (m: MovieItem) => {
    const existing = existingMovieOnly.get(m.title.toLowerCase());
    if (existing) {
      if (canRemove(existing)) {
        actions.removeOption(existing);
        toast(`Removed ${m.title}`);
      }
      return;
    }
    const metaBits = [m.year ? String(m.year) : null, m.runtimeMin ? `${m.runtimeMin} min` : null, m.rating ? `★ ${m.rating}` : null]
      .filter(Boolean)
      .join(" · ");
    actions.addOption({
      type: "movie",
      module: "movies",
      title: m.title,
      emoji: "🎬",
      description: m.overview ? `${metaBits ? `${metaBits} — ` : ""}${m.overview}`.slice(0, 400) : metaBits || null,
      imageUrl: m.posterUrl,
      url: m.url,
      metadata: {
        tmdbId: m.tmdbId,
        runtimeMin: m.runtimeMin,
        rating: m.rating,
        year: m.year,
      },
    });
    toast(`Added ${m.title} 🎬`);
  };

  const openShowtimeFormForMovie = (m: MovieItem) => {
    setSelectedMovie(m);
    setMTitle(m.title);
    if (m.runtimeMin) {
      setMRuntime(String(m.runtimeMin));
      setRuntimeSource("tmdb");
    } else {
      setMRuntime("120");
      setRuntimeSource("default");
    }
    setMIncludeTime(true);
    setMUrl("");
    setFetchNote(null);
    setFetchedImageUrl(null);
    setFetchedDescription(null);
    setFetchedTmdb(null);
    setTab("showtime");
  };

  const unfurlMovieLink = async (targetUrl?: string) => {
    const raw = (targetUrl ?? mUrl).trim();
    if (!raw) return;
    setFetchingLink(true);
    setFetchNote(null);
    try {
      const r = await api<Partial<UnfurlResult> & { error?: string; note?: string }>("POST", "/api/unfurl", { url: raw });
      if (r.error) setFetchNote(r.error);
      else if (r.note) setFetchNote(r.note);

      if (r.title) {
        setMTitle(r.title);
        if (selectedMovie && selectedMovie.title.toLowerCase() !== r.title.toLowerCase()) {
          setSelectedMovie(null);
        }
      }
      if (r.location) {
        const matchedTheater = findBayAreaTheater(r.location);
        setMTheater(matchedTheater?.name ?? r.location);
      }
      if (r.date) {
        setMDate(r.date);
      }
      if (r.startTime) {
        setMStart(r.startTime);
        setMIncludeTime(true);
      }
      const combinedText = `${r.title ?? ""} ${r.description ?? ""}`;
      if (/\bimax\b/i.test(combinedText)) setMFormat("IMAX");
      else if (/\bdolby\b/i.test(combinedText)) setMFormat("Dolby");
      else if (/\b(?:35mm|70mm)\b/i.test(combinedText)) setMFormat("35mm");
      else if (/\b3d\b/i.test(combinedText)) setMFormat("3D");

      if (r.runtimeMin && r.runtimeMin >= 30 && r.runtimeMin <= 360) {
        setMRuntime(String(r.runtimeMin));
        setRuntimeSource("tmdb");
      } else {
        const rtMatch = /\b(\d{2,3})\s*min\b/i.exec(r.description ?? "");
        if (rtMatch) {
          const mins = Number.parseInt(rtMatch[1], 10);
          if (mins >= 45 && mins <= 300) {
            setMRuntime(String(mins));
            setRuntimeSource("tmdb");
          }
        }
      }
      if (r.tmdbId || r.rating != null || r.year != null) {
        setFetchedTmdb({
          tmdbId: r.tmdbId ?? null,
          rating: r.rating ?? null,
          year: r.year ?? null,
        });
      }
      if (r.imageUrl) setFetchedImageUrl(r.imageUrl);
      if (r.description) setFetchedDescription(r.description);

      if (!r.error && !r.note && !r.title && !r.location && !r.date) {
        setFetchNote("Couldn't pull details from that link — fill in the fields below.");
      }
    } catch (err) {
      setFetchNote((err as Error).message);
    } finally {
      setFetchingLink(false);
    }
  };

  const addShowtimeOrMovie = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = mTitle.trim();
    if (!cleanTitle) return;

    const matchedMovie =
      (selectedMovie && selectedMovie.title.toLowerCase() === cleanTitle.toLowerCase() ? selectedMovie : null) ??
      (nowPlaying?.movies ?? []).find((m) => m.title.toLowerCase() === cleanTitle.toLowerCase()) ??
      null;

    const runtime = Math.max(30, Number.parseInt(mRuntime, 10) || matchedMovie?.runtimeMin || 120);
    const title = mFormat && mFormat !== "Standard" ? `${cleanTitle} (${mFormat})` : cleanTitle;
    const theaterName = mTheater.trim() || null;
    const theaterInfo = theaterName ? findBayAreaTheater(theaterName) : null;

    actions.addOption({
      type: "movie",
      module: "movies",
      title,
      emoji: "🎬",
      description: matchedMovie?.overview?.slice(0, 300) ?? fetchedDescription?.slice(0, 300) ?? null,
      imageUrl: matchedMovie?.posterUrl ?? fetchedImageUrl ?? null,
      location: theaterName,
      url: mUrl.trim() || matchedMovie?.url || null,
      date: mIncludeTime ? mDate : null,
      startTime: mIncludeTime ? mStart : null,
      endTime: mIncludeTime && mStart ? addMinutesToTime(mStart, runtime) : null,
      metadata: {
        tmdbId: matchedMovie?.tmdbId ?? fetchedTmdb?.tmdbId ?? null,
        runtimeMin: runtime,
        theater: theaterName,
        format: mFormat !== "Standard" ? mFormat : null,
        rating: matchedMovie?.rating ?? fetchedTmdb?.rating ?? null,
        year: matchedMovie?.year ?? fetchedTmdb?.year ?? null,
        lat: theaterInfo?.lat ?? null,
        lng: theaterInfo?.lng ?? null,
      },
    });

    if (mIncludeTime && mStart) {
      toast(`Added ${title} · ${formatTime(mStart)}${theaterName ? ` at ${theaterName}` : ""} 🎬`);
    } else {
      toast(`Added ${title} 🎬`);
      setSelectedMovie(null);
      setMTitle("");
      setMUrl("");
      setMRuntime("120");
      setRuntimeSource("default");
      setFetchNote(null);
      setFetchedImageUrl(null);
      setFetchedDescription(null);
      setFetchedTmdb(null);
      onClose();
    }
  };

  const moviesList = searchResults ?? nowPlaying?.movies ?? [];
  const isSearchingAll = searchResults !== null;
  const theaterChoices = useMemo(() => {
    const pref = h.preferredTheaters;
    const rest = BAY_AREA_THEATERS.map((t) => t.name).filter((n) => !pref.includes(n));
    return [...pref, ...rest];
  }, [h.preferredTheaters]);

  const googleUrl = googleShowtimesUrl({
    movie: mTitle.trim() || null,
    theater: mTheater.trim() || null,
    date: mDate,
  });
  const theaterZip = resolveTheaterZip(mTheater.trim() || null);
  const fandangoUrl = fandangoShowtimesUrl({
    theater: mTheater.trim() || null,
  });

  return (
    <Modal open={open} onClose={onClose} title="Add movies & showtimes">
      <div className="space-y-4">
        {/* Sub-tabs */}
        <div className="flex rounded-full bg-ink-100 p-1">
          {(
            [
              ["movies", "In theaters"],
              ["showtime", "Showtimes & add"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={clsx(
                "h-9 flex-1 rounded-full text-sm font-medium transition",
                tab === k ? "bg-white text-ink-900 shadow-sm" : "text-ink-500 hover:text-ink-800",
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Tab 1: TMDB Now Playing & Search */}
        {tab === "movies" && (
          <div className="space-y-3">
            {nowPlaying && !nowPlaying.configured && (
              <div className="rounded-xl bg-amber-50 p-3.5 text-xs text-amber-900">
                <b>TMDB catalog not configured yet.</b> Add a free{" "}
                <code className="rounded bg-amber-100 px-1">TMDB_API_KEY</code> to{" "}
                <code className="rounded bg-amber-100 px-1">.env.local</code> to browse live Now Playing movies with posters and runtimes. You can use{" "}
                <button type="button" onClick={() => setTab("showtime")} className="font-semibold underline">
                  Showtimes &amp; add
                </button>{" "}
                right away.
              </div>
            )}

            {nowPlaying?.configured && (
              <>
                <form
                  className="flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void runSearch();
                  }}
                >
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-400" />
                    <Input
                      value={query}
                      onChange={(e) => {
                        setQuery(e.target.value);
                        if (!e.target.value.trim()) setSearchResults(null);
                      }}
                      placeholder="Search any movie on TMDB…"
                      className="pl-9"
                    />
                  </div>
                  <Button type="submit" variant="secondary" loading={searching}>
                    Search
                  </Button>
                </form>

                {/* Source clarity banner: Now playing vs All TMDB catalog */}
                {isSearchingAll ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200/70">
                    <span className="flex items-start gap-1.5">
                      <Info className="mt-0.5 size-3.5 shrink-0" />
                      <span>
                        <b>Searching all TMDB movies</b> — includes older, upcoming, and streaming titles (not just movies in theaters).
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setQuery("");
                        setSearchResults(null);
                      }}
                      className="shrink-0 font-semibold text-amber-950 underline underline-offset-2"
                    >
                      Back to in theaters
                    </button>
                  </div>
                ) : (
                  <div className="flex items-start gap-1.5 rounded-xl bg-ink-50 px-3 py-2 text-xs text-ink-600 ring-1 ring-ink-200/60">
                    <Info className="mt-0.5 size-3.5 shrink-0 text-ink-400" />
                    <span>
                      <b className="text-ink-800">Now playing in US theaters (TMDB)</b> — includes limited &amp; indie releases. Local Bay Area showtimes vary by theater.
                    </span>
                  </div>
                )}
              </>
            )}

            {loadingNowPlaying && <p className="py-6 text-center text-sm text-ink-400">Loading movies in theaters…</p>}

            {!loadingNowPlaying && isSearchingAll && moviesList.length === 0 && (
              <p className="py-6 text-center text-sm text-ink-500">No movies matched &ldquo;{query.trim()}&rdquo;.</p>
            )}

            {!loadingNowPlaying && moviesList.length > 0 && (
              <div className="max-h-[400px] space-y-2.5 overflow-y-auto pr-0.5">
                {moviesList.map((m) => {
                  const existing = existingMovieOnly.get(m.title.toLowerCase());
                  const removable = Boolean(existing && canRemove(existing));
                  const movieGoogleUrl = googleShowtimesUrl({
                    movie: m.title,
                    theater: h.preferredTheaters[0] ?? null,
                    date: days[0] ?? h.startDate,
                  });
                  return (
                    <div
                      key={m.tmdbId}
                      className="flex gap-3 rounded-2xl bg-white p-2.5 ring-1 ring-ink-200/70 transition hover:ring-ink-300"
                    >
                      {m.posterUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={m.posterUrl} alt="" loading="lazy" className="h-24 w-16 shrink-0 rounded-lg bg-ink-100 object-cover" />
                      ) : (
                        <div className="flex h-24 w-16 shrink-0 items-center justify-center rounded-lg bg-ink-100 text-2xl">🎬</div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="font-semibold leading-snug text-ink-900">
                            {m.title}
                            {m.year && <span className="ml-1.5 text-xs font-normal text-ink-400">({m.year})</span>}
                          </h4>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-ink-500">
                          {m.runtimeMin && (
                            <span className="inline-flex items-center gap-0.5">
                              <Clock className="size-3" /> {m.runtimeMin} min
                            </span>
                          )}
                          {m.rating && (
                            <span className="inline-flex items-center gap-0.5 font-medium text-amber-700">
                              <Star className="size-3 fill-amber-400 text-amber-400" /> {m.rating}
                            </span>
                          )}
                        </div>
                        {m.overview && <p className="mt-1 line-clamp-2 text-xs text-ink-600">{m.overview}</p>}
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          <Button
                            size="sm"
                            variant={existing ? "secondary" : "primary"}
                            disabled={Boolean(existing) && !removable}
                            onClick={() => toggleMovieOption(m)}
                            className="h-7 px-2.5 text-xs"
                          >
                            {existing ? (
                              <>
                                <Check className="size-3" /> {removable ? "Added ✓" : "Added"}
                              </>
                            ) : (
                              <>
                                <Plus className="size-3" /> Vote on movie
                              </>
                            )}
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => openShowtimeFormForMovie(m)}
                            className="h-7 px-2.5 text-xs"
                          >
                            <Ticket className="size-3" /> Add showtime
                          </Button>
                          <a
                            href={movieGoogleUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-xs font-medium text-ink-600 transition hover:bg-ink-100 hover:text-ink-900"
                          >
                            Google times <ExternalLink className="size-3" />
                          </a>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Check showtimes on Google/Fandango + fast add showtime */}
        {tab === "showtime" && (
          <form onSubmit={addShowtimeOrMovie} className="space-y-3.5">
            {/* Quick showtime lookup links */}
            <div className="rounded-2xl bg-brand-50/60 p-3.5 ring-1 ring-brand-200/70">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-brand-900">Check live local showtimes</p>
                  <p className="text-[11px] text-brand-800/80">
                    Open Fandango or Google to check times near {theaterZip}, then drop the showtime below.
                  </p>
                </div>
              </div>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <a
                  href={fandangoUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white px-3 text-xs font-semibold text-ink-900 shadow-xs ring-1 ring-ink-200 transition hover:bg-ink-50"
                >
                  <Ticket className="size-3.5 text-brand-600" />
                  Fandango ({theaterZip})
                  <ExternalLink className="size-3 text-ink-400" />
                </a>
                <a
                  href={googleUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white/80 px-3 text-xs font-medium text-ink-700 ring-1 ring-ink-200/80 transition hover:bg-white hover:text-ink-900"
                >
                  Google Showtimes
                  <ExternalLink className="size-3 text-ink-400" />
                </a>
              </div>
            </div>

            {/* Smart link autofill (replaces separate "Link or indie" modal) */}
            <Field
              label="Paste a theater, Fandango, or indie screening link (optional)"
              hint="Fandango, AMC, Regal, Alamo Drafthouse, Roxie, or Letterboxd — paste to autofill below."
            >
              <div className="flex gap-2">
                <Input
                  value={mUrl}
                  onChange={(e) => setMUrl(e.target.value)}
                  onPaste={(e) => {
                    const pasted = e.clipboardData.getData("text").trim();
                    if (/^https?:\/\//i.test(pasted)) {
                      setTimeout(() => void unfurlMovieLink(pasted), 0);
                    }
                  }}
                  placeholder="https://www.fandango.com/… or theater / screening link"
                  inputMode="url"
                />
                <Button
                  type="button"
                  variant="secondary"
                  loading={fetchingLink}
                  disabled={!mUrl.trim()}
                  onClick={() => void unfurlMovieLink()}
                >
                  <Sparkles className="size-4" /> Fetch
                </Button>
              </div>
            </Field>

            {fetchNote && (
              <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200/70">
                {fetchNote}
              </p>
            )}

            {fetchedImageUrl && !selectedMovie && (
              <div className="flex items-center gap-2.5 rounded-xl bg-ink-50 p-2 ring-1 ring-ink-200/70">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={fetchedImageUrl} alt="" className="h-12 w-9 shrink-0 rounded object-cover bg-ink-200" />
                <span className="flex-1 text-xs text-ink-600">Preview poster loaded from link</span>
                <button
                  type="button"
                  onClick={() => setFetchedImageUrl(null)}
                  className="text-xs font-medium text-ink-500 hover:text-ink-900"
                >
                  Remove
                </button>
              </div>
            )}

            {selectedMovie && (
              <div className="flex items-center gap-2.5 rounded-xl bg-ink-50 p-2 ring-1 ring-ink-200/70">
                {selectedMovie.posterUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={selectedMovie.posterUrl} alt="" className="h-12 w-8 shrink-0 rounded object-cover" />
                ) : (
                  <div className="flex h-12 w-8 shrink-0 items-center justify-center rounded bg-ink-200 text-sm">🎬</div>
                )}
                <div className="min-w-0 flex-1 text-xs">
                  <p className="truncate font-semibold text-ink-900">{selectedMovie.title}</p>
                  <p className="text-ink-500">
                    Poster &amp; details linked from TMDB
                    {selectedMovie.runtimeMin ? ` · ${selectedMovie.runtimeMin} min` : ""}
                    {selectedMovie.rating ? ` · ★ ${selectedMovie.rating}` : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedMovie(null);
                    setMTitle("");
                  }}
                  className="rounded-full p-1 text-ink-400 hover:bg-ink-200/70 hover:text-ink-700"
                  aria-label="Clear selected movie"
                >
                  <X className="size-4" />
                </button>
              </div>
            )}

            <Field label="Movie title">
              <Input
                value={mTitle}
                onChange={(e) => {
                  const next = e.target.value;
                  setMTitle(next);
                  if (selectedMovie && next !== selectedMovie.title) {
                    setSelectedMovie(null);
                  }
                  if (!next.trim() && runtimeSource !== "manual") {
                    setMRuntime("120");
                    setRuntimeSource("default");
                  }
                }}
                placeholder="e.g. Sinners, Marty Supreme, Dune"
                maxLength={120}
              />
            </Field>

            <div className="space-y-1.5">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Theater (optional)">
                  <Input
                    list="bay-area-theaters-list"
                    value={mTheater}
                    onChange={(e) => setMTheater(e.target.value)}
                    placeholder="e.g. Alamo Drafthouse"
                  />
                  <datalist id="bay-area-theaters-list">
                    {theaterChoices.map((t) => (
                      <option key={t} value={t} />
                    ))}
                  </datalist>
                </Field>
                <Field label="Format">
                  <Select value={mFormat} onChange={(e) => setMFormat(e.target.value)}>
                    <option value="Standard">Standard</option>
                    <option value="IMAX">IMAX</option>
                    <option value="Dolby">Dolby Cinema</option>
                    <option value="35mm">35mm / 70mm</option>
                    <option value="3D">3D</option>
                  </Select>
                </Field>
              </div>

              {h.preferredTheaters.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="text-[11px] text-ink-400">Preferred:</span>
                  {h.preferredTheaters.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setMTheater(t)}
                      className={clsx(
                        "rounded-full px-2.5 py-0.5 text-[11px] font-medium transition",
                        mTheater === t
                          ? "bg-ink-900 text-white"
                          : "bg-ink-100 text-ink-700 hover:bg-ink-200",
                      )}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <label className="flex items-center gap-2 text-sm text-ink-700">
              <input
                type="checkbox"
                checked={mIncludeTime}
                onChange={(e) => setMIncludeTime(e.target.checked)}
                className="size-4 accent-brand-500"
              />
              Include a specific showtime (pairs directly with When2Meet)
            </label>

            {mIncludeTime && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-3 gap-2.5">
                  <Field label="Day">
                    <Select value={mDate} onChange={(e) => setMDate(e.target.value)}>
                      {mDate && !days.includes(mDate) && (
                        <option value={mDate}>{formatDate(mDate)}</option>
                      )}
                      {days.map((d) => (
                        <option key={d} value={d}>
                          {formatDate(d)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Start time">
                    <Input type="time" value={mStart} onChange={(e) => setMStart(e.target.value)} />
                  </Field>
                  <Field label={runtimeSource === "tmdb" ? "Runtime (min) · TMDB" : "Runtime (min)"}>
                    <Input
                      type="number"
                      min={30}
                      max={360}
                      value={mRuntime}
                      onChange={(e) => {
                        setMRuntime(e.target.value);
                        setRuntimeSource("manual");
                      }}
                    />
                  </Field>
                </div>

                {/* Quick evening showtime chips */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-ink-400">Quick times:</span>
                  {QUICK_SHOWTIMES.map((t) => (
                    <button
                      key={t.value}
                      type="button"
                      onClick={() => setMStart(t.value)}
                      className={clsx(
                        "rounded-full px-2.5 py-1 text-xs font-medium transition",
                        mStart === t.value
                          ? "bg-brand-500 text-white"
                          : "bg-ink-100 text-ink-700 hover:bg-ink-200",
                      )}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {addedShowtimesForCurrentTitle.length > 0 && (
              <div className="rounded-xl bg-emerald-50/70 px-3 py-2 text-xs text-emerald-900 ring-1 ring-emerald-200/70">
                <p className="font-medium">Already added for {mTitle.trim()}:</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {addedShowtimesForCurrentTitle.map((o) => (
                    <Badge key={o.id} tone="green" className="gap-1">
                      {o.date ? formatDate(o.date) : ""} {o.startTime ? formatTime(o.startTime) : ""}
                      {o.location ? ` · ${o.location}` : ""}
                      {canRemove(o) && (
                        <button
                          type="button"
                          onClick={() => actions.removeOption(o)}
                          className="ml-0.5 rounded-full hover:text-red-700"
                          aria-label={`Remove ${o.title}`}
                        >
                          <X className="size-3" />
                        </button>
                      )}
                    </Badge>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-xs text-ink-400">
                {mIncludeTime ? "Tip: add multiple times in a row, then click Done." : ""}
              </span>
              <div className="flex gap-2">
                <Button type="button" variant="ghost" onClick={onClose}>
                  Done
                </Button>
                <Button type="submit" disabled={!mTitle.trim()}>
                  <Film className="size-4" /> {mIncludeTime ? "Add showtime" : "Add movie"}
                </Button>
              </div>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}

const KNOWN_FORMATS = ["Standard", "IMAX", "Dolby", "35mm", "3D"] as const;

function stripFormatSuffix(title: string, format: string | null | undefined): string {
  if (!format) return title;
  const suffix = ` (${format})`;
  if (title.toLowerCase().endsWith(suffix.toLowerCase())) {
    return title.slice(0, -suffix.length).trim();
  }
  return title;
}

export function EditMovieModal({
  open,
  option,
  onClose,
  data,
  actions,
}: {
  open: boolean;
  option: OptionDTO;
  onClose: () => void;
  data: HangoutDTO;
  actions: OptionActions;
}) {
  const toast = useToast();
  const h = data.hangout;
  const days = useMemo(() => dateRange(h.startDate, h.endDate), [h.startDate, h.endDate]);

  const initialFormat =
    option.metadata?.format && KNOWN_FORMATS.includes(option.metadata.format as (typeof KNOWN_FORMATS)[number])
      ? option.metadata.format
      : "Standard";

  const [title, setTitle] = useState(() => stripFormatSuffix(option.title, option.metadata?.format));
  const [theater, setTheater] = useState(option.location ?? option.metadata?.theater ?? "");
  const [format, setFormat] = useState(initialFormat);
  const [includeTime, setIncludeTime] = useState(Boolean(option.date && option.startTime));
  const [date, setDate] = useState(option.date ?? days[0] ?? h.startDate);
  const [start, setStart] = useState(option.startTime ?? "19:30");
  const [runtime, setRuntime] = useState(String(option.metadata?.runtimeMin ?? 120));
  const [url, setUrl] = useState(option.url ?? "");
  const [lookingUpRuntime, setLookingUpRuntime] = useState(false);

  const theaterChoices = useMemo(() => {
    const pref = h.preferredTheaters;
    const rest = BAY_AREA_THEATERS.map((t) => t.name).filter((n) => !pref.includes(n));
    return [...pref, ...rest];
  }, [h.preferredTheaters]);

  const lookupTmdbRuntime = async () => {
    const q = title.trim();
    if (!q) return;
    setLookingUpRuntime(true);
    try {
      const res = await api<{ movies: MovieItem[] }>("GET", `/api/movies/search?q=${encodeURIComponent(q)}`);
      const top =
        res.movies.find((m) => m.title.toLowerCase() === q.toLowerCase()) ??
        res.movies.find((m) => Boolean(m.runtimeMin)) ??
        null;
      if (top?.runtimeMin) {
        setRuntime(String(top.runtimeMin));
        toast(`Runtime updated to ${top.runtimeMin} min from TMDB`);
      } else {
        toast("Couldn't find runtime on TMDB for that title", "error");
      }
    } catch (err) {
      toast((err as Error).message || "TMDB lookup failed", "error");
    } finally {
      setLookingUpRuntime(false);
    }
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) return;
    const runtimeMin = Math.max(30, Number.parseInt(runtime, 10) || 120);
    const fullTitle = format && format !== "Standard" ? `${cleanTitle} (${format})` : cleanTitle;
    const theaterName = theater.trim() || null;
    const theaterInfo = theaterName ? findBayAreaTheater(theaterName) : null;

    actions.updateOption(option, {
      title: fullTitle,
      location: theaterName,
      url: url.trim() || null,
      date: includeTime ? date : null,
      startTime: includeTime ? start : null,
      endTime: includeTime && start ? addMinutesToTime(start, runtimeMin) : null,
      metadata: {
        runtimeMin,
        theater: theaterName,
        format: format !== "Standard" ? format : null,
        lat: theaterInfo?.lat ?? option.metadata?.lat ?? null,
        lng: theaterInfo?.lng ?? option.metadata?.lng ?? null,
      },
    });
    toast("Movie updated 🎬");
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="Edit movie & showtime">
      <form onSubmit={save} className="space-y-3.5">
        <Field label="Movie title">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} autoFocus />
        </Field>

        <div className="space-y-1.5">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Theater (optional)">
              <Input
                list="edit-bay-area-theaters-list"
                value={theater}
                onChange={(e) => setTheater(e.target.value)}
                placeholder="e.g. AMC Metreon 16"
              />
              <datalist id="edit-bay-area-theaters-list">
                {theaterChoices.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            </Field>
            <Field label="Format">
              <Select value={format} onChange={(e) => setFormat(e.target.value)}>
                <option value="Standard">Standard</option>
                <option value="IMAX">IMAX</option>
                <option value="Dolby">Dolby Cinema</option>
                <option value="35mm">35mm / 70mm</option>
                <option value="3D">3D</option>
              </Select>
            </Field>
          </div>

          {h.preferredTheaters.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="text-[11px] text-ink-400">Preferred:</span>
              {h.preferredTheaters.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTheater(t)}
                  className={clsx(
                    "rounded-full px-2.5 py-0.5 text-[11px] font-medium transition",
                    theater === t
                      ? "bg-ink-900 text-white"
                      : "bg-ink-100 text-ink-700 hover:bg-ink-200",
                  )}
                >
                  {t}
                </button>
              ))}
            </div>
          )}
        </div>

        <label className="flex items-center gap-2 text-sm text-ink-700">
          <input
            type="checkbox"
            checked={includeTime}
            onChange={(e) => setIncludeTime(e.target.checked)}
            className="size-4 accent-brand-500"
          />
          Include a specific showtime (pairs directly with When2Meet)
        </label>

        {includeTime && (
          <div className="space-y-2.5">
            <div className="grid grid-cols-3 gap-2.5">
              <Field label="Day">
                <Select value={date} onChange={(e) => setDate(e.target.value)}>
                  {date && !days.includes(date) && <option value={date}>{formatDate(date)}</option>}
                  {days.map((d) => (
                    <option key={d} value={d}>
                      {formatDate(d)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Start time">
                <Input type="time" value={start} onChange={(e) => setStart(e.target.value)} />
              </Field>
              <Field label="Runtime (min)">
                <Input type="number" min={30} max={360} value={runtime} onChange={(e) => setRuntime(e.target.value)} />
              </Field>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-ink-400">Quick times:</span>
                {QUICK_SHOWTIMES.map((t) => (
                  <button
                    key={t.value}
                    type="button"
                    onClick={() => setStart(t.value)}
                    className={clsx(
                      "rounded-full px-2.5 py-1 text-xs font-medium transition",
                      start === t.value
                        ? "bg-brand-500 text-white"
                        : "bg-ink-100 text-ink-700 hover:bg-ink-200",
                    )}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              {data.features.tmdbEnabled && (
                <button
                  type="button"
                  disabled={lookingUpRuntime || !title.trim()}
                  onClick={() => void lookupTmdbRuntime()}
                  className="text-xs font-medium text-brand-600 hover:text-brand-700 disabled:opacity-50"
                >
                  {lookingUpRuntime ? "Looking up…" : "Sync runtime from TMDB"}
                </button>
              )}
            </div>
          </div>
        )}

        <Field label="Tickets / movie link (optional)">
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" inputMode="url" />
        </Field>

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={!title.trim()}>
            <Check className="size-4" /> Save changes
          </Button>
        </div>
      </form>
    </Modal>
  );
}
