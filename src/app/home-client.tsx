"use client";

import { ArrowRight, CalendarHeart, Compass, Sparkles, Users } from "lucide-react";
import Link from "next/link";
import useSWR from "swr";
import { EventCard } from "@/components/event-card";
import { Badge, Card } from "@/components/ui";
import { fetcher, useMe } from "@/lib/client";
import { MODULE_META } from "@/lib/modules";
import { formatDateRange, thisWeekend, todayLA } from "@/lib/time";
import type { EventDTO, HangoutSummary } from "@/lib/types";

export function HomeClient() {
  const { user, error: meError, mutate: retryMe } = useMe();
  const { data: mine, error: hangoutsError, mutate: retryHangouts } = useSWR<{ hangouts: HangoutSummary[] }>(
    user ? "/api/hangouts" : null,
    fetcher,
    { keepPreviousData: true, errorRetryCount: 2 },
  );
  const wk = thisWeekend();
  const { data: ev } = useSWR<{ events: EventDTO[] }>(`/api/events?from=${wk.start}&to=${wk.end}&limit=120`, fetcher);
  const today = todayLA();
  const upcoming = (mine?.hangouts ?? []).filter((h) => (h.lockedDate ?? h.endDate) >= today);
  const pastCount = (mine?.hangouts ?? []).length - upcoming.length;
  const picks = pickVariety(ev?.events ?? [], 10);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
      {/* Hero */}
      <section className="relative mt-6 overflow-hidden rounded-[2rem] bg-ink-900 px-6 py-12 text-white sm:mt-10 sm:px-12 sm:py-16">
        <div className="absolute -right-16 -top-16 size-72 rounded-full bg-brand-500/40 blur-3xl" />
        <div className="absolute -bottom-24 left-1/3 size-72 rounded-full bg-amber-400/20 blur-3xl" />
        <div className="relative max-w-2xl">
          <Badge tone="brand" className="bg-white/10 text-brand-200">
            <Sparkles className="size-3" /> Bay Area
          </Badge>
          <h1 className="mt-4 text-4xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">
            Less group-chat chaos.
            <br />
            <span className="text-brand-300">More hanging out.</span>
          </h1>
          <p className="mt-4 max-w-lg text-base text-ink-300 sm:text-lg">
            Pick some dates, toss in ideas (your pickleball paddles, that street fair, a show), share one link, and
            we&apos;ll find the time and plan that works for everyone.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link
              href="/new"
              className="inline-flex h-12 items-center gap-2 rounded-full bg-brand-500 px-6 font-medium text-white shadow-lg shadow-brand-900/30 transition hover:bg-brand-400"
            >
              Start a hangout <ArrowRight className="size-4" />
            </Link>
            <Link
              href="/discover"
              className="inline-flex h-12 items-center gap-2 rounded-full bg-white/10 px-6 font-medium text-white ring-1 ring-white/20 transition hover:bg-white/15"
            >
              <Compass className="size-4" /> What&apos;s on this weekend
            </Link>
          </div>
        </div>
      </section>

      {/* Your hangouts */}
      {(meError || hangoutsError) && !mine && (
        <section className="mt-8">
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200/70">
            <span>Couldn&apos;t load your hangouts right now.</span>
            <button
              type="button"
              onClick={() => {
                if (meError) void retryMe();
                if (hangoutsError) void retryHangouts();
              }}
              className="font-semibold underline"
            >
              Retry
            </button>
          </div>
        </section>
      )}
      {upcoming.length > 0 && (
        <section className="mt-10">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-xl font-semibold tracking-tight">Your hangouts</h2>
            {pastCount > 0 && (
              <Link href="/me#hangouts" className="text-sm font-medium text-brand-600 hover:text-brand-700">
                Past hangouts ({pastCount}) →
              </Link>
            )}
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {upcoming.map((h) => (
              <Link key={h.id} href={`/h/${h.id}`}>
                <Card className="p-4 transition hover:-translate-y-0.5 hover:shadow-pop">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-semibold text-ink-900">{h.title}</h3>
                    {h.status === "locked" ? <Badge tone="green">Planned ✓</Badge> : h.isHost ? <Badge tone="brand">Host</Badge> : null}
                  </div>
                  <p className="mt-1 text-sm text-ink-500">{formatDateRange(h.startDate, h.endDate)}</p>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-500">
                    <span className="flex items-center gap-1.5">
                      <Users className="size-3.5" />
                      {h.respondedCount}/{h.participantCount} responded
                    </span>
                    {(h.modules.length > 1 || h.modules[0] !== "activities") && (
                      <span className="flex items-center gap-1">
                        {h.modules.map((m) => (
                          <Badge key={m} tone="neutral">
                            {MODULE_META[m].emoji} {MODULE_META[m].shortLabel}
                          </Badge>
                        ))}
                      </span>
                    )}
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Weekend picks */}
      <section className="mt-10">
        <div className="flex items-end justify-between">
          <div>
            <h2 className="text-xl font-semibold tracking-tight">This weekend around the Bay</h2>
            <p className="text-sm text-ink-500">{formatDateRange(wk.start, wk.end)}</p>
          </div>
          <Link href="/discover" className="flex items-center gap-1 text-sm font-medium text-brand-600 hover:text-brand-700">
            See all <ArrowRight className="size-4" />
          </Link>
        </div>
        {ev && picks.length === 0 ? (
          <p className="mt-4 rounded-2xl bg-white p-5 text-sm text-ink-500 ring-1 ring-ink-200">
            No events loaded yet. Run <code className="rounded bg-ink-100 px-1">npm run scrape</code> (or wait for the
            daily cron) to pull listings.
          </p>
        ) : (
          <div className="no-scrollbar -mx-4 mt-4 flex gap-3 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6">
            {(ev ? picks : Array.from({ length: 4 }, () => null)).map((e, i) =>
              e ? (
                <EventCard key={e.id} event={e} compact showDate={e.date !== today} />
              ) : (
                <div key={i} className="h-72 w-72 shrink-0 animate-pulse rounded-2xl bg-ink-100" />
              ),
            )}
          </div>
        )}
      </section>

      {/* How it works */}
      <section className="mt-14 grid gap-4 sm:grid-cols-3">
        {[
          { icon: <Sparkles className="size-5" />, title: "Add your stuff", body: "Save the gear you own and the things you love: paddles, Catan, karaoke, hikes." },
          { icon: <CalendarHeart className="size-5" />, title: "Start a hangout", body: "Pick dates, add ideas and local events, and share one link. Friends just type their name." },
          { icon: <Users className="size-5" />, title: "Let the group decide", body: "Everyone paints their free time and votes. We suggest the best time and plan." },
        ].map((s, i) => (
          <Card key={s.title} className="p-5">
            <div className="flex size-10 items-center justify-center rounded-xl bg-brand-100 text-brand-600">{s.icon}</div>
            <h3 className="mt-3 font-semibold">
              <span className="text-ink-400">{i + 1}.</span> {s.title}
            </h3>
            <p className="mt-1 text-sm text-ink-500">{s.body}</p>
          </Card>
        ))}
      </section>
      <div className="mt-6 text-center">
        <Link href="/me" className="text-sm font-medium text-brand-600 hover:text-brand-700">
          Set up your activities →
        </Link>
      </div>
    </div>
  );
}

/** A varied set: prefer events with images, one per category round-robin. */
function pickVariety(list: EventDTO[], n: number): EventDTO[] {
  const withImg = list.filter((e) => e.imageUrl);
  const pool = withImg.length >= n ? withImg : list;
  const byCat = new Map<string, EventDTO[]>();
  for (const e of pool) {
    const k = e.category ?? "other";
    byCat.set(k, [...(byCat.get(k) ?? []), e]);
  }
  const out: EventDTO[] = [];
  const queues = [...byCat.values()];
  while (out.length < n && queues.some((q) => q.length)) {
    for (const q of queues) {
      const e = q.shift();
      if (e) out.push(e);
      if (out.length >= n) break;
    }
  }
  return out;
}
