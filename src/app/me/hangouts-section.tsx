"use client";

import { CalendarDays, ChevronDown, ChevronUp, History, Plus, Users } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { Badge, Button, Card } from "@/components/ui";
import { fetcher } from "@/lib/client";
import { MODULE_META } from "@/lib/modules";
import { formatDate, formatDateRange, todayLA } from "@/lib/time";
import type { HangoutSummary } from "@/lib/types";

export function MyHangoutsSection() {
  const { data, error, isLoading, mutate } = useSWR<{ hangouts: HangoutSummary[] }>("/api/hangouts", fetcher, {
    keepPreviousData: true,
    errorRetryCount: 2,
  });
  const [showPast, setShowPast] = useState(false);

  const today = todayLA();
  const all = data?.hangouts ?? [];
  const upcoming = all
    .filter((h) => (h.lockedDate ?? h.endDate) >= today)
    .sort((a, b) => (a.lockedDate ?? a.startDate).localeCompare(b.lockedDate ?? b.startDate));
  const past = all
    .filter((h) => (h.lockedDate ?? h.endDate) < today)
    .sort((a, b) => (b.lockedDate ?? b.endDate).localeCompare(a.lockedDate ?? a.endDate));

  return (
    <Card id="hangouts" className="mt-8 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl bg-brand-100 text-brand-600">
            <CalendarDays className="size-5" />
          </span>
          <div>
            <h2 className="flex items-center gap-2 font-semibold text-ink-900">
              Your hangouts
              {all.length > 0 && <Badge tone={upcoming.length ? "brand" : "neutral"}>{upcoming.length} upcoming</Badge>}
            </h2>
            <p className="text-xs text-ink-500">Every hangout you&apos;ve created or joined.</p>
          </div>
        </div>
        <Link href="/new">
          <Button size="sm">
            <Plus className="size-4" /> New hangout
          </Button>
        </Link>
      </div>

      {error && !data ? (
        <div className="mt-4 flex items-center justify-between rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
          <span>Couldn&apos;t load your hangouts.</span>
          <button type="button" onClick={() => void mutate()} className="font-semibold underline">
            Retry
          </button>
        </div>
      ) : isLoading && !data ? (
        <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
          <div className="h-20 animate-pulse rounded-xl bg-ink-100" />
          <div className="h-20 animate-pulse rounded-xl bg-ink-100" />
        </div>
      ) : all.length === 0 ? (
        <p className="mt-4 rounded-xl bg-ink-50 p-4 text-sm text-ink-500">
          No hangouts yet.{" "}
          <Link href="/new" className="font-medium text-brand-600 hover:underline">
            Start one
          </Link>{" "}
          or join via a friend&apos;s invite link.
        </p>
      ) : (
        <>
          {upcoming.length > 0 ? (
            <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
              {upcoming.map((h) => (
                <HangoutMiniCard key={h.id} h={h} />
              ))}
            </div>
          ) : (
            <p className="mt-4 text-sm text-ink-500">No upcoming hangouts right now.</p>
          )}

          {past.length > 0 && (
            <div className="mt-4 border-t border-ink-100 pt-3">
              <button
                type="button"
                onClick={() => setShowPast((s) => !s)}
                className="flex w-full items-center justify-between rounded-xl px-1 py-1 text-left text-sm font-medium text-ink-600 transition hover:text-ink-900"
              >
                <span className="flex items-center gap-2">
                  <History className="size-4 text-ink-400" />
                  Past hangouts
                  <Badge tone="neutral">{past.length}</Badge>
                </span>
                {showPast ? <ChevronUp className="size-4 text-ink-400" /> : <ChevronDown className="size-4 text-ink-400" />}
              </button>
              {showPast && (
                <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                  {past.map((h) => (
                    <HangoutMiniCard key={h.id} h={h} past />
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </Card>
  );
}

function HangoutMiniCard({ h, past }: { h: HangoutSummary; past?: boolean }) {
  return (
    <Link
      href={`/h/${h.id}`}
      className={
        past
          ? "block rounded-xl bg-ink-50/80 p-3.5 ring-1 ring-ink-200/60 transition hover:bg-ink-100/70"
          : "block rounded-xl bg-white p-3.5 ring-1 ring-ink-200/80 transition hover:-translate-y-0.5 hover:ring-brand-300"
      }
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className={past ? "truncate text-sm font-semibold text-ink-700" : "truncate text-sm font-semibold text-ink-900"}>
          {h.title}
        </h3>
        {h.status === "locked" ? (
          <Badge tone={past ? "neutral" : "green"}>{past ? "Done" : "Planned ✓"}</Badge>
        ) : h.isHost ? (
          <Badge tone={past ? "neutral" : "brand"}>Host</Badge>
        ) : null}
      </div>
      <p className="mt-0.5 text-xs text-ink-500">
        {h.status === "locked" && h.lockedDate ? formatDate(h.lockedDate, { long: true }) : formatDateRange(h.startDate, h.endDate)}
      </p>
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5 text-xs text-ink-500">
        <span className="flex items-center gap-1">
          <Users className="size-3.5" />
          {h.respondedCount}/{h.participantCount} responded
        </span>
        {(h.modules.length > 1 || h.modules[0] !== "activities") && (
          <span className="flex items-center gap-1">
            {h.modules.map((m) => (
              <Badge key={m} tone="neutral" className="text-[10px]">
                {MODULE_META[m].emoji} {MODULE_META[m].shortLabel}
              </Badge>
            ))}
          </span>
        )}
      </div>
    </Link>
  );
}
