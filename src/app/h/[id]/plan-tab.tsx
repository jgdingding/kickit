"use client";

import { CalendarDays, Clock, Lock, Trophy, Users } from "lucide-react";
import { useState } from "react";
import { EventImage } from "@/components/event-card";
import { Avatar, Badge, Button, Card, EmptyState } from "@/components/ui";
import type { Recommendation, RecOutput, TimeWindow } from "@/lib/recommend";
import { formatDate, formatMinRange } from "@/lib/time";
import type { HangoutDTO } from "@/lib/types";
import { LockModal, type LockDraft } from "./lock-modal";

export function PlanTab({
  data,
  rec,
  reload,
  showTime,
  goTo,
}: {
  data: HangoutDTO;
  rec: RecOutput;
  reload: () => void;
  showTime: (w: TimeWindow) => void;
  goTo: (t: "when" | "what") => void;
}) {
  const isHost = !!data.me?.isHost;
  const h = data.hangout;
  const optionById = new Map(data.options.map((o) => [o.id, o]));
  const total = data.participants.length;
  const responded = rec.responded.length;
  const [draft, setDraft] = useState<LockDraft | null>(null);
  const names = new Map(data.participants.map((p) => [p.userId, p.name]));

  /** Opens the lock dialog prefilled with a suggestion; the host can adjust before confirming. */
  const lock = (_key: string, optionId: string | null, slot: { date: string; startMin: number; endMin: number }) =>
    setDraft({ optionId, ...slot });

  const lockModal = draft && (
    <LockModal
      key={`${draft.optionId}-${draft.date}-${draft.startMin}`}
      open
      onClose={() => setDraft(null)}
      data={data}
      rec={rec}
      initial={draft}
      onLocked={() => {
        reload();
        window.scrollTo({ top: 0, behavior: "smooth" });
      }}
    />
  );

  if (responded === 0) {
    return (
      <EmptyState
        emoji="🗓️"
        title="No availability yet"
        action={<Button onClick={() => goTo("when")}>Add your availability</Button>}
      >
        Once people mark when they&apos;re free, we&apos;ll suggest the best times and activities here.
      </EmptyState>
    );
  }

  const [top, ...rest] = rec.recommendations;

  return (
    <div className="space-y-6">
      {/* Progress */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-white px-4 py-3 ring-1 ring-ink-200/70">
        <Users className="size-4 text-ink-500" />
        <span className="text-sm text-ink-700">
          <b>{responded}</b> of {total} have shared availability
        </span>
        <div className="h-1.5 w-28 overflow-hidden rounded-full bg-ink-100">
          <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${(responded / Math.max(total, 1)) * 100}%` }} />
        </div>
        {responded < total && (
          <span className="text-sm text-ink-500">
            Waiting on {data.participants.filter((p) => !rec.responded.includes(p.userId)).map((p) => p.name).join(", ")}
          </span>
        )}
      </div>

      {top ? (
        <TopPick
          r={top}
          option={optionById.get(top.optionId)!}
          isHost={isHost}
          locked={h.status === "locked" && h.lockedOptionId === top.optionId}
          onLock={() => lock(top.optionId, top.optionId, top.suggested)}
          onShowTime={() => showTime(top.window)}
        />
      ) : (
        <EmptyState
          emoji="💡"
          title={data.options.length ? "No activity fits a shared time yet" : "Add some activity ideas"}
          action={<Button onClick={() => goTo("what")}>{data.options.length ? "Review activities" : "Add ideas"}</Button>}
        >
          {data.options.length
            ? "Try adding more availability or ideas without fixed times."
            : "We'll pair the most-loved ideas with the best times."}
        </EmptyState>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {rest.length > 0 && (
          <section>
            <h3 className="mb-3 font-semibold">Runners-up</h3>
            <div className="space-y-2">
              {rest.slice(0, 6).map((r, i) => {
                const o = optionById.get(r.optionId)!;
                return (
                  <Card key={r.optionId} className="flex items-center gap-3 p-3">
                    <span className="w-5 text-center text-sm font-semibold text-ink-400">{i + 2}</span>
                    <EventImage src={o.imageUrl} emoji={o.emoji ?? "✨"} className="size-11 shrink-0 rounded-lg" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold">{o.title}</div>
                      <button onClick={() => showTime(r.window)} className="text-left text-xs text-ink-500 hover:text-ink-800">
                        {formatDate(r.suggested.date)} · {formatMinRange(r.suggested.startMin, r.suggested.endMin)} · {r.reasons[0]}
                      </button>
                    </div>
                    {isHost && (
                      <Button size="sm" variant="secondary" onClick={() => lock(r.optionId, r.optionId, r.suggested)}>
                        <Lock className="size-3.5" />
                        <span className="hidden sm:inline">Lock</span>
                      </Button>
                    )}
                  </Card>
                );
              })}
            </div>
          </section>
        )}

        <section>
          <h3 className="mb-3 font-semibold">Best times</h3>
          {rec.bestTimes.length === 0 ? (
            <p className="rounded-2xl bg-white p-4 text-sm text-ink-500 ring-1 ring-ink-200/70">
              No window of {h.minDurationMin / 60}h+ works for enough people yet.
            </p>
          ) : (
            <div className="space-y-2">
              {rec.bestTimes.map((w) => {
                const everyone = w.attendees.length === responded;
                const key = `t-${w.date}-${w.startMin}-${w.attendees.length}`;
                return (
                  <Card key={key} className="flex items-center gap-3 p-3">
                    <div className="flex size-11 shrink-0 flex-col items-center justify-center rounded-lg bg-ink-900 text-white">
                      <span className="text-[10px] uppercase leading-none">{formatDate(w.date).slice(0, 3)}</span>
                      <span className="text-base font-semibold leading-tight">{Number(w.date.slice(8))}</span>
                    </div>
                    <button className="min-w-0 flex-1 text-left" onClick={() => showTime(w)}>
                      <div className="text-sm font-semibold">{formatMinRange(w.startMin, w.endMin)}</div>
                      <div className="flex items-center gap-1 text-xs text-ink-500">
                        {everyone ? (
                          <Badge tone="green">Everyone</Badge>
                        ) : (
                          <>
                            {w.attendees.length}/{responded}: {w.attendees.map((a) => names.get(a)).join(", ")}
                          </>
                        )}
                      </div>
                    </button>
                    {isHost && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          lock(key, null, {
                            date: w.date,
                            startMin: w.startMin,
                            endMin: Math.min(w.endMin, w.startMin + Math.max(h.minDurationMin, 120)),
                          })
                        }
                        title="Lock this time (activity TBD)"
                      >
                        <Lock className="size-3.5" />
                      </Button>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {rec.unscheduled.length > 0 && (
        <section>
          <h3 className="mb-2 font-semibold text-ink-700">Didn&apos;t make the cut</h3>
          <ul className="space-y-1 text-sm text-ink-500">
            {rec.unscheduled.map((u) => (
              <li key={u.optionId}>
                <span className="font-medium text-ink-700">{optionById.get(u.optionId)?.title}</span>: {u.reason}
              </li>
            ))}
          </ul>
        </section>
      )}

      {lockModal}
      {!isHost && <p className="text-center text-xs text-ink-400">The host can lock in a plan once everyone&apos;s weighed in.</p>}
    </div>
  );
}

function TopPick({
  r,
  option,
  isHost,
  locked,
  onLock,
  onShowTime,
}: {
  r: Recommendation;
  option: HangoutDTO["options"][number];
  isHost: boolean;
  locked: boolean;
  onLock: () => void;
  onShowTime: () => void;
}) {
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-col sm:flex-row">
        <EventImage src={option.imageUrl} emoji={option.emoji ?? "✨"} className="h-40 w-full text-6xl sm:h-auto sm:w-56" />
        <div className="flex-1 p-5">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-brand-600">
            <Trophy className="size-4" /> Top pick
          </div>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight">{option.title}</h2>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-600">
            <span className="flex items-center gap-1.5">
              <CalendarDays className="size-4" /> {formatDate(r.suggested.date, { long: true })}
            </span>
            <button onClick={onShowTime} className="flex items-center gap-1.5 hover:text-ink-900">
              <Clock className="size-4" /> {formatMinRange(r.suggested.startMin, r.suggested.endMin)}
            </button>
          </div>
          {r.kind !== "fixed" && r.window.endMin - r.window.startMin > r.suggested.endMin - r.suggested.startMin && (
            <p className="mt-1 text-xs text-ink-500">
              Group is free {formatMinRange(r.window.startMin, r.window.endMin)}; pick any time in there.
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-1.5">
            {r.reasons.map((reason) => (
              <Badge key={reason} tone={reason.startsWith("Everyone") ? "green" : "neutral"}>
                {reason}
              </Badge>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center">
              <div className="flex -space-x-1.5">
                {r.attendees.map((n) => (
                  <Avatar key={n} name={n} size="sm" ring />
                ))}
              </div>
              {r.missing.length > 0 && <span className="ml-2 text-xs text-ink-500">Missing {r.missing.join(", ")}</span>}
            </div>
            {isHost &&
              (locked ? (
                <Badge tone="green">Locked in ✓</Badge>
              ) : (
                <Button onClick={onLock} className="shadow-md">
                  <Lock className="size-4" /> Review &amp; lock in
                </Button>
              ))}
          </div>
        </div>
      </div>
    </Card>
  );
}
