"use client";

import clsx from "clsx";
import { Check, Clock, Film, MapPin, Plus, Search, Star, Ticket } from "lucide-react";
import { useMemo, useState } from "react";
import useSWR from "swr";
import { Badge, Button, Chip, Field, Input, Modal, Select, useToast } from "@/components/ui";
import { api, fetcher } from "@/lib/client";
import {
  addMinutesToTime,
  BAY_AREA_THEATERS,
  findBayAreaTheater,
  type MovieItem,
  type ShowtimeSlot,
} from "@/lib/movies-shared";
import { dateRange, formatDate, formatTime } from "@/lib/time";
import type { HangoutDTO, OptionDTO } from "@/lib/types";
import type { OptionActions } from "./what-tab";

type NowPlayingRes = {
  configured: boolean;
  cached: boolean;
  movies: MovieItem[];
  serpApiEnabled: boolean;
  serpApiUsage?: { used: number; limit: number };
};

type ShowtimesRes = {
  configured: boolean;
  cached: boolean;
  quotaExceeded: boolean;
  usage?: { used: number; limit: number };
  showtimes: ShowtimeSlot[];
};

const THEATER_AREAS = ["San Francisco", "East Bay", "Peninsula", "South Bay", "North Bay"] as const;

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
  const [tab, setTab] = useState<"movies" | "showtimes" | "manual">(data.features.tmdbEnabled ? "movies" : "manual");
  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<MovieItem[] | null>(null);
  const [searching, setSearching] = useState(false);

  // Showtimes tab state
  const [stDate, setStDate] = useState(days[0] ?? h.startDate);
  const [stTheater, setStTheater] = useState(h.preferredTheaters[0] ?? BAY_AREA_THEATERS[0].name);
  const [stMovie, setStMovie] = useState<MovieItem | null>(null);
  const [stMovieText, setStMovieText] = useState("");
  const [stBusy, setStBusy] = useState(false);
  const [stRes, setStRes] = useState<ShowtimesRes | null>(null);
  const [stError, setStError] = useState<string | null>(null);

  // Manual movie/showtime state
  const [mTitle, setMTitle] = useState("");
  const [mTheater, setMTheater] = useState(h.preferredTheaters[0] ?? "");
  const [mDate, setMDate] = useState(days[0] ?? h.startDate);
  const [mStart, setMStart] = useState("19:30");
  const [mRuntime, setMRuntime] = useState("120");
  const [mFormat, setMFormat] = useState("Standard");
  const [mUrl, setMUrl] = useState("");
  const [mIncludeTime, setMIncludeTime] = useState(true);

  const { data: nowPlaying, isLoading: loadingNowPlaying } = useSWR<NowPlayingRes>(
    open ? "/api/movies/now-playing" : null,
    fetcher,
    { revalidateOnFocus: false },
  );

  const meId = data.me!.id;
  const isHost = data.me!.isHost;
  const canRemove = (o: OptionDTO) => o.addedBy === meId || isHost;

  // Match existing movie options by title (+ optional date/time/theater for showtime slots)
  const existingMovieOnly = useMemo(() => {
    const map = new Map<string, OptionDTO>();
    for (const o of data.options) {
      if (o.module === "movies" && !o.startTime) map.set(o.title.toLowerCase(), o);
    }
    return map;
  }, [data.options]);

  const existingShowtime = useMemo(() => {
    const map = new Map<string, OptionDTO>();
    for (const o of data.options) {
      if (o.module === "movies" && o.startTime) {
        const key = `${o.title.toLowerCase()}|${o.date ?? ""}|${o.startTime}|${(o.location ?? "").toLowerCase()}`;
        map.set(key, o);
      }
    }
    return map;
  }, [data.options]);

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

  const openShowtimesForMovie = (m: MovieItem) => {
    setStMovie(m);
    setStMovieText(m.title);
    setStRes(null);
    setStError(null);
    setTab("showtimes");
  };

  const fetchShowtimes = async () => {
    setStBusy(true);
    setStError(null);
    try {
      const qs = new URLSearchParams({ date: stDate });
      if (stTheater.trim()) qs.set("theater", stTheater.trim());
      if (stMovieText.trim()) qs.set("movie", stMovieText.trim());
      const res = await api<ShowtimesRes>("GET", `/api/movies/showtimes?${qs}`);
      setStRes(res);
    } catch (err) {
      setStError((err as Error).message);
    } finally {
      setStBusy(false);
    }
  };

  const toggleShowtimeSlot = (slot: ShowtimeSlot) => {
    const title = slot.format && slot.format.toLowerCase() !== "standard" ? `${slot.movieTitle} (${slot.format})` : slot.movieTitle;
    const key = `${title.toLowerCase()}|${slot.date}|${slot.startTime}|${slot.theater.toLowerCase()}`;
    const existing = existingShowtime.get(key);
    if (existing) {
      if (canRemove(existing)) {
        actions.removeOption(existing);
        toast(`Removed ${slot.movieTitle} at ${formatTime(slot.startTime)}`);
      }
      return;
    }
    const matchedMovie =
      (stMovie && stMovie.title.toLowerCase() === slot.movieTitle.toLowerCase() ? stMovie : null) ??
      (nowPlaying?.movies ?? []).find((m) => m.title.toLowerCase() === slot.movieTitle.toLowerCase()) ??
      null;
    const runtime = matchedMovie?.runtimeMin ?? 120;
    const theaterInfo = findBayAreaTheater(slot.theater);

    actions.addOption({
      type: "movie",
      module: "movies",
      title,
      emoji: "🎬",
      description: matchedMovie?.overview?.slice(0, 300) ?? null,
      imageUrl: matchedMovie?.posterUrl ?? null,
      url: matchedMovie?.url ?? null,
      location: slot.theater,
      date: slot.date,
      startTime: slot.startTime,
      endTime: addMinutesToTime(slot.startTime, runtime),
      metadata: {
        tmdbId: matchedMovie?.tmdbId ?? null,
        runtimeMin: runtime,
        theater: slot.theater,
        format: slot.format,
        rating: matchedMovie?.rating ?? null,
        year: matchedMovie?.year ?? null,
        lat: theaterInfo?.lat ?? null,
        lng: theaterInfo?.lng ?? null,
      },
    });
    toast(`Added ${slot.movieTitle} · ${formatTime(slot.startTime)} at ${slot.theater}`);
  };

  const addManualMovie = (e: React.FormEvent) => {
    e.preventDefault();
    if (!mTitle.trim()) return;
    const runtime = Math.max(30, Number.parseInt(mRuntime, 10) || 120);
    const title = mFormat && mFormat !== "Standard" ? `${mTitle.trim()} (${mFormat})` : mTitle.trim();
    const theaterInfo = mTheater.trim() ? findBayAreaTheater(mTheater.trim()) : null;
    actions.addOption({
      type: "movie",
      module: "movies",
      title,
      emoji: "🎬",
      location: mTheater.trim() || null,
      url: mUrl.trim() || null,
      date: mIncludeTime ? mDate : null,
      startTime: mIncludeTime ? mStart : null,
      endTime: mIncludeTime && mStart ? addMinutesToTime(mStart, runtime) : null,
      metadata: {
        runtimeMin: runtime,
        theater: mTheater.trim() || null,
        format: mFormat !== "Standard" ? mFormat : null,
        lat: theaterInfo?.lat ?? null,
        lng: theaterInfo?.lng ?? null,
      },
    });
    toast(`Added ${title} 🎬`);
    setMTitle("");
    setMUrl("");
    onClose();
  };

  const moviesList = searchResults ?? nowPlaying?.movies ?? [];
  const theaterChoices = useMemo(() => {
    const pref = h.preferredTheaters;
    const rest = BAY_AREA_THEATERS.map((t) => t.name).filter((n) => !pref.includes(n));
    return [...pref, ...rest];
  }, [h.preferredTheaters]);

  return (
    <Modal open={open} onClose={onClose} title="Add movies & showtimes">
      <div className="space-y-4">
        {/* Sub-tabs */}
        <div className="flex rounded-full bg-ink-100 p-1">
          {(
            [
              ["movies", "In theaters"],
              ["showtimes", "Showtimes"],
              ["manual", "Manual entry"],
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
                <code className="rounded bg-amber-100 px-1">TMDB_API_KEY</code> to <code className="rounded bg-amber-100 px-1">.env.local</code>{" "}
                to browse live Now Playing movies with posters and runtimes. You can use{" "}
                <button type="button" onClick={() => setTab("manual")} className="font-semibold underline">
                  Manual entry
                </button>{" "}
                right away.
              </div>
            )}

            {nowPlaying?.configured && (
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
                    placeholder="Search any movie…"
                    className="pl-9"
                  />
                </div>
                <Button type="submit" variant="secondary" loading={searching}>
                  Search
                </Button>
              </form>
            )}

            {loadingNowPlaying && <p className="py-6 text-center text-sm text-ink-400">Loading movies in theaters…</p>}

            {!loadingNowPlaying && moviesList.length > 0 && (
              <div className="max-h-[420px] space-y-2.5 overflow-y-auto pr-0.5">
                {moviesList.map((m) => {
                  const existing = existingMovieOnly.get(m.title.toLowerCase());
                  const removable = Boolean(existing && canRemove(existing));
                  return (
                    <div
                      key={m.tmdbId}
                      className="flex gap-3 rounded-2xl bg-white p-2.5 ring-1 ring-ink-200/70 transition hover:ring-ink-300"
                    >
                      {m.posterUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={m.posterUrl} alt="" loading="lazy" className="h-24 w-16 shrink-0 rounded-lg object-cover bg-ink-100" />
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
                        <div className="mt-2 flex flex-wrap gap-1.5">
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
                            variant="ghost"
                            onClick={() => openShowtimesForMovie(m)}
                            className="h-7 px-2.5 text-xs"
                          >
                            <Ticket className="size-3" /> Showtimes →
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Live SerpApi Showtimes */}
        {tab === "showtimes" && (
          <div className="space-y-3">
            {!data.features.serpApiEnabled && (
              <div className="rounded-xl bg-amber-50 p-3.5 text-xs text-amber-900">
                <b>Live showtimes need a free SerpApi key.</b> Set{" "}
                <code className="rounded bg-amber-100 px-1">SERPAPI_API_KEY</code> in <code className="rounded bg-amber-100 px-1">.env.local</code>{" "}
                (cached in Postgres so repeated lookups use 0 extra quota), or add a showtime on the{" "}
                <button type="button" onClick={() => setTab("manual")} className="font-semibold underline">
                  Manual entry
                </button>{" "}
                tab.
              </div>
            )}

            <div className="grid gap-2.5 sm:grid-cols-2">
              <Field label="Day">
                <Select value={stDate} onChange={(e) => setStDate(e.target.value)}>
                  {days.map((d) => (
                    <option key={d} value={d}>
                      {formatDate(d, { long: true })}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Theater">
                <Select value={stTheater} onChange={(e) => setStTheater(e.target.value)}>
                  {h.preferredTheaters.length > 0 && (
                    <optgroup label="Preferred for this hangout">
                      {h.preferredTheaters.map((t) => (
                        <option key={`pref-${t}`} value={t}>
                          ★ {t}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  <optgroup label="Bay Area theaters">
                    {theaterChoices
                      .filter((t) => !h.preferredTheaters.includes(t))
                      .map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                  </optgroup>
                </Select>
              </Field>
            </div>

            <Field label="Movie (optional — leave blank for all movies at this theater)">
              <Input
                value={stMovieText}
                onChange={(e) => {
                  setStMovieText(e.target.value);
                  if (stMovie && e.target.value !== stMovie.title) setStMovie(null);
                }}
                placeholder="e.g. Dune, Wicked, Anora…"
              />
            </Field>

            <div className="flex items-center justify-between gap-2">
              <Button onClick={fetchShowtimes} loading={stBusy} disabled={!data.features.serpApiEnabled}>
                <Ticket className="size-4" /> Fetch showtimes
              </Button>
              {stRes?.usage && (
                <span className="text-xs text-ink-400">
                  {stRes.cached ? "Cached ✓ · " : ""}
                  {stRes.usage.used}/{stRes.usage.limit} monthly lookups
                </span>
              )}
            </div>

            {stError && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{stError}</p>}

            {stRes?.quotaExceeded && (
              <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
                Monthly SerpApi lookup cap reached ({stRes.usage?.used}/{stRes.usage?.limit}). Use{" "}
                <button type="button" onClick={() => setTab("manual")} className="font-semibold underline">
                  Manual entry
                </button>{" "}
                for now.
              </p>
            )}

            {stRes && !stRes.quotaExceeded && stRes.configured && (
              <ShowtimesList
                slots={stRes.showtimes}
                existingShowtime={existingShowtime}
                canRemove={canRemove}
                onToggle={toggleShowtimeSlot}
              />
            )}
          </div>
        )}

        {/* Tab 3: Manual entry (always works, 0 API keys needed) */}
        {tab === "manual" && (
          <form onSubmit={addManualMovie} className="space-y-3">
            <Field label="Movie title">
              <Input
                value={mTitle}
                onChange={(e) => setMTitle(e.target.value)}
                placeholder="e.g. Sinners, Marty Supreme, The Brutalist"
                maxLength={120}
                autoFocus
              />
            </Field>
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
              <div className="grid grid-cols-3 gap-2.5">
                <Field label="Day">
                  <Select value={mDate} onChange={(e) => setMDate(e.target.value)}>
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
                <Field label="Runtime (min)">
                  <Input type="number" min={30} max={360} value={mRuntime} onChange={(e) => setMRuntime(e.target.value)} />
                </Field>
              </div>
            )}

            <Field label="Tickets / trailer link (optional)">
              <Input value={mUrl} onChange={(e) => setMUrl(e.target.value)} placeholder="https://…" inputMode="url" />
            </Field>

            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="ghost" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={!mTitle.trim()}>
                <Film className="size-4" /> Add to hangout
              </Button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}

function ShowtimesList({
  slots,
  existingShowtime,
  canRemove,
  onToggle,
}: {
  slots: ShowtimeSlot[];
  existingShowtime: Map<string, OptionDTO>;
  canRemove: (o: OptionDTO) => boolean;
  onToggle: (slot: ShowtimeSlot) => void;
}) {
  if (!slots.length) {
    return (
      <p className="rounded-xl bg-ink-50 p-4 text-center text-sm text-ink-500">
        No showtimes returned for that date &amp; theater yet. Try a nearby date or add one manually.
      </p>
    );
  }

  // Group by movie + theater
  const groups = new Map<string, { movieTitle: string; theater: string; slots: ShowtimeSlot[] }>();
  for (const s of slots) {
    const key = `${s.movieTitle}||${s.theater}`;
    const g = groups.get(key) ?? { movieTitle: s.movieTitle, theater: s.theater, slots: [] };
    g.slots.push(s);
    groups.set(key, g);
  }

  return (
    <div className="max-h-80 space-y-2.5 overflow-y-auto pr-0.5">
      {[...groups.values()].map((g) => (
        <div key={`${g.movieTitle}-${g.theater}`} className="rounded-xl bg-white p-3 ring-1 ring-ink-200/70">
          <div className="font-semibold text-ink-900">{g.movieTitle}</div>
          <div className="mt-0.5 flex items-center gap-1 text-xs text-ink-500">
            <MapPin className="size-3" /> {g.theater}
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {g.slots.map((s) => {
              const title = s.format && s.format.toLowerCase() !== "standard" ? `${s.movieTitle} (${s.format})` : s.movieTitle;
              const key = `${title.toLowerCase()}|${s.date}|${s.startTime}|${s.theater.toLowerCase()}`;
              const existing = existingShowtime.get(key);
              const removable = Boolean(existing && canRemove(existing));
              return (
                <button
                  key={`${s.startTime}-${s.format ?? "std"}`}
                  type="button"
                  disabled={Boolean(existing) && !removable}
                  onClick={() => onToggle(s)}
                  className={clsx(
                    "inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition active:scale-95",
                    existing
                      ? "bg-brand-500 text-white"
                      : "bg-ink-100 text-ink-800 hover:bg-brand-100 hover:text-brand-800",
                  )}
                >
                  {existing && <Check className="size-3" />}
                  {formatTime(s.startTime)}
                  {s.format && s.format.toLowerCase() !== "standard" && (
                    <Badge tone={existing ? "neutral" : "brand"} className="px-1.5 py-0 text-[10px]">
                      {s.format}
                    </Badge>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
