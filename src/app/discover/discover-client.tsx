"use client";

import clsx from "clsx";
import { LayoutGrid, Map as MapIcon, RefreshCw, Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import useSWR from "swr";
import { EventCard } from "@/components/event-card";
import { EventMap } from "@/components/event-map";
import { Button, Chip, Input, Modal, Select, useToast } from "@/components/ui";
import { CATEGORIES, categoryEmoji, type CategoryKey } from "@/lib/categories";
import { api, fetcher, useMe } from "@/lib/client";
import { AREAS } from "@/lib/geo";
import { addDays, formatDate, formatDateRange, nextWeekend, thisWeekend, todayLA } from "@/lib/time";
import { formatPrice, type EventDTO, type HangoutSummary } from "@/lib/types";

type When = "today" | "tomorrow" | "weekend" | "next-weekend" | "week";
type Price = "any" | "free" | "20";

export function DiscoverClient() {
  const today = todayLA();
  const ranges: Record<When, { start: string; end: string; label: string }> = useMemo(() => {
    const wk = thisWeekend(today);
    const nwk = nextWeekend(today);
    return {
      today: { start: today, end: today, label: "Today" },
      tomorrow: { start: addDays(today, 1), end: addDays(today, 1), label: "Tomorrow" },
      weekend: { ...wk, label: "This weekend" },
      "next-weekend": { ...nwk, label: "Next weekend" },
      week: { start: today, end: addDays(today, 6), label: "Next 7 days" },
    };
  }, [today]);

  const [when, setWhen] = useState<When>("weekend");
  const [price, setPrice] = useState<Price>("any");
  const [area, setArea] = useState("");
  const [hood, setHood] = useState("");
  const [cat, setCat] = useState<CategoryKey | "">("");
  const [q, setQ] = useState("");
  const [view, setView] = useState<"list" | "map">("list");
  const [adding, setAdding] = useState<EventDTO | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const toast = useToast();

  const r = ranges[when];
  const qs = new URLSearchParams({ from: r.start, to: r.end, limit: "600", facets: "1" });
  if (price === "free") qs.set("free", "1");
  if (price === "20") qs.set("maxPrice", "20");
  if (area) qs.set("area", area);
  if (hood) qs.set("neighborhood", hood);
  if (cat) qs.set("category", cat);
  const { data, isLoading, mutate } = useSWR<{ events: EventDTO[]; neighborhoods?: { area: string; neighborhood: string; count: number }[] }>(
    `/api/events?${qs}`,
    fetcher,
    { keepPreviousData: true },
  );

  const term = q.trim().toLowerCase();
  const events = (data?.events ?? []).filter(
    (e) => !term || `${e.title} ${e.venue ?? ""} ${e.neighborhood ?? ""} ${e.description ?? ""}`.toLowerCase().includes(term),
  );
  const byDay = new Map<string, EventDTO[]>();
  for (const e of events) byDay.set(e.date, [...(byDay.get(e.date) ?? []), e]);
  const hoods = (data?.neighborhoods ?? []).filter((n) => !area || n.area === area);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">What&apos;s happening</h1>
          <p className="mt-1 text-ink-500">
            {formatDateRange(r.start, r.end)} around the Bay · {events.length} events
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-full bg-ink-200/70 p-1">
            <button
              type="button"
              onClick={() => setView("list")}
              className={clsx(
                "flex h-8 items-center gap-1.5 rounded-full px-3 text-sm font-medium transition",
                view === "list" ? "bg-white text-ink-900 shadow-xs" : "text-ink-600 hover:text-ink-900",
              )}
            >
              <LayoutGrid className="size-4" /> List
            </button>
            <button
              type="button"
              onClick={() => setView("map")}
              className={clsx(
                "flex h-8 items-center gap-1.5 rounded-full px-3 text-sm font-medium transition",
                view === "map" ? "bg-white text-ink-900 shadow-xs" : "text-ink-600 hover:text-ink-900",
              )}
            >
              <MapIcon className="size-4" /> Map
            </button>
          </div>
          {process.env.NODE_ENV !== "production" && (
            <Button
              variant="secondary"
              size="sm"
              loading={refreshing}
              onClick={async () => {
                setRefreshing(true);
                try {
                  const res = await api<{ summaries: { source: string; count: number; status: string }[] }>("GET", "/api/cron/scrape");
                  toast(res.summaries.map((s) => `${s.source}: ${s.status === "ok" ? s.count : s.status}`).join(" · "));
                  mutate();
                } catch (err) {
                  toast((err as Error).message, "error");
                } finally {
                  setRefreshing(false);
                }
              }}
            >
              <RefreshCw className="size-4" /> Refresh listings (dev)
            </Button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="sticky top-14 z-20 -mx-4 mt-5 space-y-2 border-b border-ink-200/70 bg-ink-50/90 px-4 py-3 backdrop-blur-md sm:-mx-6 sm:px-6">
        <div className="no-scrollbar fade-x -mx-4 flex gap-2 overflow-x-auto px-4 sm:-mx-6 sm:px-6">
          {(Object.keys(ranges) as When[]).map((k) => (
            <Chip key={k} active={when === k} onClick={() => setWhen(k)}>
              {ranges[k].label}
            </Chip>
          ))}
          <span className="mx-1 w-px shrink-0 bg-ink-200" />
          <Chip active={price === "free"} onClick={() => setPrice(price === "free" ? "any" : "free")}>Free</Chip>
          <Chip active={price === "20"} onClick={() => setPrice(price === "20" ? "any" : "20")}>Under $20</Chip>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-400" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search events, venues…" className="pl-9" />
          </div>
          <div className="grid grid-cols-3 gap-2 sm:flex">
            <Select value={area} onChange={(e) => { setArea(e.target.value); setHood(""); }} className="pl-3 text-sm sm:w-40 sm:text-[15px]">
              <option value="">Anywhere</option>
              {AREAS.map((a) => <option key={a} value={a}>{a}</option>)}
            </Select>
            <Select value={hood} onChange={(e) => setHood(e.target.value)} className="pl-3 text-sm sm:w-44 sm:text-[15px]" disabled={!hoods.length}>
              <option value="">{area === "San Francisco" ? "Neighborhood" : "City"}</option>
              {hoods.map((n) => (
                <option key={`${n.area}-${n.neighborhood}`} value={n.neighborhood}>{n.neighborhood} ({n.count})</option>
              ))}
            </Select>
            <Select value={cat} onChange={(e) => setCat(e.target.value as CategoryKey | "")} className="pl-3 text-sm sm:w-44 sm:text-[15px]">
              <option value="">Any type</option>
              {(Object.keys(CATEGORIES) as CategoryKey[]).map((c) => (
                <option key={c} value={c}>{CATEGORIES[c].emoji} {CATEGORIES[c].label}</option>
              ))}
            </Select>
          </div>
        </div>
      </div>

      {/* Results */}
      {isLoading && !data ? (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => <div key={i} className="h-72 animate-pulse rounded-2xl bg-ink-100" />)}
        </div>
      ) : events.length === 0 ? (
        <div className="mt-12 text-center">
          <div className="text-4xl">🔍</div>
          <p className="mt-2 font-medium">No events match.</p>
          <p className="text-sm text-ink-500">
            Try widening the filters. If listings haven&apos;t been scraped yet, run <code className="rounded bg-ink-100 px-1">npm run scrape</code>.
          </p>
        </div>
      ) : view === "map" ? (
        <div className="mt-5">
          <EventMap events={events} onAdd={setAdding} />
        </div>
      ) : (
        [...byDay.entries()].map(([day, list]) => (
          <section key={day} className="mt-8">
            <h2 className="mb-3 text-lg font-semibold">
              {day === today ? "Today" : formatDate(day, { long: true })}
              <span className="ml-2 text-sm font-normal text-ink-400">{list.length}</span>
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {list.map((e) => (
                <EventCard key={e.id} event={e} showDate={false} onAdd={setAdding} />
              ))}
            </div>
          </section>
        ))
      )}

      <AddToHangoutModal event={adding} onClose={() => setAdding(null)} />
    </div>
  );
}

function AddToHangoutModal({ event, onClose }: { event: EventDTO | null; onClose: () => void }) {
  const { user } = useMe();
  const toast = useToast();
  const { data } = useSWR<{ hangouts: HangoutSummary[] }>(event && user ? "/api/hangouts" : null, fetcher);
  const today = todayLA();
  const open = (data?.hangouts ?? []).filter((h) => h.endDate >= today && h.status === "open");
  const fits = (h: HangoutSummary) => !!event && event.date >= h.startDate && event.date <= h.endDate;

  return (
    <Modal open={!!event} onClose={onClose} title="Add to a hangout">
      {event && (
        <>
          <p className="mb-4 text-sm text-ink-600">
            <b>{event.title}</b> · {formatDate(event.date)}
          </p>
          {!user || open.length === 0 ? (
            <div className="rounded-xl bg-ink-50 p-4 text-sm text-ink-600">
              You don&apos;t have any open hangouts yet.{" "}
              <Link href={`/new?title=${encodeURIComponent(event.title.slice(0, 60))}`} className="font-medium text-brand-600">
                Start one →
              </Link>
            </div>
          ) : (
            <div className="space-y-2">
              {open.map((h) => (
                <button
                  key={h.id}
                  onClick={async () => {
                    try {
                      await api("POST", `/api/hangouts/${h.id}/options`, {
                        type: "event",
                        title: event.title,
                        emoji: categoryEmoji(event.category),
                        description: event.description,
                        url: event.url,
                        imageUrl: event.imageUrl,
                        location: [event.venue, event.neighborhood ?? event.city].filter(Boolean).join(" · ") || event.address,
                        priceText: formatPrice(event),
                        isFree: event.isFree ?? (event.priceMin === 0 ? true : null),
                        date: event.date,
                        startTime: event.startTime,
                        endTime: event.endTime,
                        eventId: event.id,
                      });
                      toast(`Added to ${h.title}`);
                      onClose();
                    } catch (err) {
                      toast((err as Error).message, "error");
                    }
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-xl bg-white p-3 text-left ring-1 ring-ink-200 transition hover:ring-brand-300"
                >
                  <span>
                    <span className="block text-sm font-semibold">{h.title}</span>
                    <span className="text-xs text-ink-500">{formatDateRange(h.startDate, h.endDate)}</span>
                  </span>
                  {!fits(h) && <span className="text-xs text-amber-700">Outside dates</span>}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </Modal>
  );
}
