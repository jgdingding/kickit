"use client";

import { CalendarDays, Clock, Lock, MapPin, Sparkles, Trophy, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { EventImage } from "@/components/event-card";
import { Avatar, Badge, Button, Card, EmptyState } from "@/components/ui";
import { MODULE_META, type HangoutModule } from "@/lib/modules";
import type { PairedItinerary, Recommendation, RecOutput, TimeWindow } from "@/lib/recommend";
import { formatDate, formatMinRange } from "@/lib/time";
import type { HangoutDTO, OptionDTO } from "@/lib/types";
import { LockModal, type LockDraft } from "./lock-modal";
import { PlanExplorer, type PlanExplorerState } from "./plan-explorer";

export function PlanTab({
  data,
  rec,
  reload,
  customExplorer,
  onChangeExplorer,
  showTime,
  goTo,
}: {
  data: HangoutDTO;
  rec: RecOutput;
  reload: () => void;
  customExplorer: PlanExplorerState | null;
  onChangeExplorer: (next: PlanExplorerState | null) => void;
  showTime: (w: TimeWindow) => void;
  goTo: (t: "when" | "what") => void;
}) {
  const isHost = !!data.me?.isHost;
  const h = data.hangout;
  const isCombined = h.modules.length > 1;
  const optionById = new Map(data.options.map((o) => [o.id, o]));
  const total = data.participants.length;
  const responded = rec.responded.length;
  const [draft, setDraft] = useState<LockDraft | null>(null);
  const names = new Map(data.participants.map((p) => [p.userId, p.name]));

  const defaultExplorer = useMemo<PlanExplorerState>(() => {
    const paired = isCombined ? rec.pairedItinerary : null;
    const topRec = rec.recommendations[0];
    const bestWin = rec.bestTimes[0];
    const selectedByModule: Partial<Record<HangoutModule, string>> = {};
    if (paired) {
      for (const step of paired.steps) selectedByModule[step.module] = step.optionId;
      return { date: paired.date, startMin: paired.startMin, endMin: paired.endMin, selectedByModule };
    }
    for (const m of h.modules) {
      const pick = rec.recommendationsByModule[m]?.[0]?.optionId ?? data.options.find((o) => o.module === m)?.id;
      if (pick) selectedByModule[m] = pick;
    }
    if (topRec) {
      return {
        date: topRec.suggested.date,
        startMin: topRec.suggested.startMin,
        endMin: topRec.suggested.endMin,
        selectedByModule,
      };
    }
    if (bestWin) {
      return {
        date: bestWin.date,
        startMin: bestWin.startMin,
        endMin: Math.min(bestWin.endMin, bestWin.startMin + Math.max(h.minDurationMin, 120)),
        selectedByModule,
      };
    }
    return {
      date: h.startDate,
      startMin: h.dayStartMin,
      endMin: Math.min(h.dayEndMin, h.dayStartMin + Math.max(h.minDurationMin, 120)),
      selectedByModule,
    };
  }, [isCombined, rec, h.modules, h.startDate, h.dayStartMin, h.dayEndMin, h.minDurationMin, data.options]);

  // Sanitize saved explorer state in case hangout dates changed or an option was deleted on another tab.
  const explorer = useMemo<PlanExplorerState>(() => {
    if (!customExplorer) return defaultExplorer;
    const validDate =
      customExplorer.date >= h.startDate && customExplorer.date <= h.endDate
        ? customExplorer.date
        : defaultExplorer.date;
    const optionIds = new Set(data.options.map((o) => o.id));
    const cleanedByMod: Partial<Record<HangoutModule, string>> = {};
    for (const [m, oid] of Object.entries(customExplorer.selectedByModule)) {
      if (oid && optionIds.has(oid)) cleanedByMod[m as HangoutModule] = oid;
    }
    return {
      ...customExplorer,
      date: validDate,
      selectedByModule: cleanedByMod,
    };
  }, [customExplorer, defaultExplorer, h.startDate, h.endDate, data.options]);

  const tryInExplorer = (patch: Partial<PlanExplorerState>, mod?: HangoutModule, optionId?: string) => {
    const base = explorer;
    onChangeExplorer({
      ...base,
      ...patch,
      selectedByModule: mod ? { ...base.selectedByModule, [mod]: optionId } : (patch.selectedByModule ?? base.selectedByModule),
    });
  };

  const lock = (
    optionId: string | null,
    slot: { date: string; startMin: number; endMin: number },
    optionIds?: string[],
  ) => setDraft({ optionId, optionIds, ...slot });

  const lockModal = draft && (
    <LockModal
      key={`${(draft.optionIds ?? [draft.optionId]).join(",")}-${draft.date}-${draft.startMin}`}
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
        Once people mark when they&apos;re free, we&apos;ll suggest the best times and plans here.
      </EmptyState>
    );
  }

  const [top, ...rest] = rec.recommendations;
  const paired = isCombined ? rec.pairedItinerary : null;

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

      {/* Combined Paired Itinerary Top Pick OR Standalone Top Pick */}
      {paired ? (
        <PairedItineraryCard
          itinerary={paired}
          optionById={optionById}
          isHost={isHost}
          locked={
            h.status === "locked" &&
            paired.steps.every((s) => h.lockedOptionIds.includes(s.optionId))
          }
          onLock={() =>
            lock(
              paired.steps[0].optionId,
              { date: paired.date, startMin: paired.startMin, endMin: paired.endMin },
              paired.steps.map((s) => s.optionId),
            )
          }
          onShowTime={() => showTime(paired.window)}
        />
      ) : top ? (
        <TopPick
          r={top}
          option={optionById.get(top.optionId)!}
          isHost={isHost}
          locked={h.status === "locked" && h.lockedOptionId === top.optionId}
          onLock={() => lock(top.optionId, top.suggested)}
          onShowTime={() => showTime(top.window)}
        />
      ) : (
        <EmptyState
          emoji="💡"
          title={data.options.length ? "Nothing fits a shared time yet" : "Add some ideas first"}
          action={<Button onClick={() => goTo("what")}>{data.options.length ? "Review options" : "Add ideas"}</Button>}
        >
          {data.options.length
            ? "Try adding more availability or options without fixed times."
            : "We'll pair the most-loved picks with the best times."}
        </EmptyState>
      )}

      {/* Flexible interactive Plan explorer: pick any time + any option(s) */}
      <PlanExplorer
        data={data}
        rec={rec}
        state={explorer}
        isCustomized={Boolean(customExplorer)}
        onReset={() => onChangeExplorer(null)}
        onChange={onChangeExplorer}
        isHost={isHost}
        onLock={(optionIds, slot) => lock(optionIds[0] ?? null, slot, optionIds)}
        onShowTime={showTime}
      />

      {/* Per-module breakdown when combined */}
      {isCombined && rec.recommendations.length > 0 && (
        <div className="grid gap-6 lg:grid-cols-2">
          {h.modules.map((mod) => {
            const meta = MODULE_META[mod];
            const list = rec.recommendationsByModule[mod] ?? [];
            return (
              <section key={mod}>
                <h3 className="mb-3 flex items-center gap-1.5 font-semibold">
                  <span>{meta.emoji}</span> Top {meta.shortLabel.toLowerCase()} picks
                </h3>
                {list.length === 0 ? (
                  <p className="rounded-2xl bg-white p-4 text-sm text-ink-500 ring-1 ring-ink-200/70">
                    No {meta.shortLabel.toLowerCase()} options fit a shared time yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {list.slice(0, 4).map((r, i) => {
                      const o = optionById.get(r.optionId)!;
                      return (
                        <Card key={r.optionId} className="flex items-center gap-3 p-3">
                          <span className="w-5 text-center text-sm font-semibold text-ink-400">{i + 1}</span>
                          <EventImage src={o.imageUrl} emoji={o.emoji ?? meta.emoji} className="size-11 shrink-0 rounded-lg" />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-semibold">{o.title}</div>
                            <button
                              onClick={() => tryInExplorer({ date: r.suggested.date, startMin: r.suggested.startMin, endMin: r.suggested.endMin }, mod, o.id)}
                              className="text-left text-xs text-ink-500 hover:text-brand-600"
                              title="Load into explorer above"
                            >
                              {formatDate(r.suggested.date)} · {formatMinRange(r.suggested.startMin, r.suggested.endMin)} · {r.reasons[0]}
                            </button>
                          </div>
                          {isHost && (
                            <Button size="sm" variant="secondary" onClick={() => lock(r.optionId, r.suggested)}>
                              <Lock className="size-3.5" />
                              <span className="hidden sm:inline">Lock</span>
                            </Button>
                          )}
                        </Card>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {!isCombined && rest.length > 0 && (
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
                      <button
                        onClick={() => tryInExplorer({ date: r.suggested.date, startMin: r.suggested.startMin, endMin: r.suggested.endMin }, r.module, o.id)}
                        className="text-left text-xs text-ink-500 hover:text-brand-600"
                        title="Load into explorer above"
                      >
                        {formatDate(r.suggested.date)} · {formatMinRange(r.suggested.startMin, r.suggested.endMin)} · {r.reasons[0]}
                      </button>
                    </div>
                    {isHost && (
                      <Button size="sm" variant="secondary" onClick={() => lock(r.optionId, r.suggested)}>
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

        <section className={isCombined ? "lg:col-span-2" : ""}>
          <h3 className="mb-3 font-semibold">Best times</h3>
          {rec.bestTimes.length === 0 ? (
            <p className="rounded-2xl bg-white p-4 text-sm text-ink-500 ring-1 ring-ink-200/70">
              No window of {h.minDurationMin / 60}h+ works for enough people yet.
            </p>
          ) : (
            <div className={isCombined ? "grid gap-2 sm:grid-cols-2" : "space-y-2"}>
              {rec.bestTimes.map((w) => {
                const everyone = w.attendees.length === responded;
                const key = `t-${w.date}-${w.startMin}-${w.attendees.length}`;
                return (
                  <Card key={key} className="flex items-center gap-3 p-3">
                    <div className="flex size-11 shrink-0 flex-col items-center justify-center rounded-lg bg-ink-900 text-white">
                      <span className="text-[10px] uppercase leading-none">{formatDate(w.date).slice(0, 3)}</span>
                      <span className="text-base font-semibold leading-tight">{Number(w.date.slice(8))}</span>
                    </div>
                    <button
                      className="min-w-0 flex-1 text-left"
                      onClick={() =>
                        tryInExplorer({
                          date: w.date,
                          startMin: w.startMin,
                          endMin: Math.min(w.endMin, w.startMin + Math.max(h.minDurationMin, 120)),
                        })
                      }
                      title="Inspect this time in the explorer above"
                    >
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
                          lock(null, {
                            date: w.date,
                            startMin: w.startMin,
                            endMin: Math.min(w.endMin, w.startMin + Math.max(h.minDurationMin, 120)),
                          })
                        }
                        title="Lock this time (TBD)"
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

function PairedItineraryCard({
  itinerary,
  optionById,
  isHost,
  locked,
  onLock,
  onShowTime,
}: {
  itinerary: PairedItinerary;
  optionById: Map<string, OptionDTO>;
  isHost: boolean;
  locked: boolean;
  onLock: () => void;
  onShowTime: () => void;
}) {
  return (
    <Card className="overflow-hidden">
      <div className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-brand-600">
            <Sparkles className="size-4" /> Recommended itinerary
          </div>
          <button
            onClick={onShowTime}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-600 hover:text-ink-900"
          >
            <CalendarDays className="size-4" />
            {formatDate(itinerary.date, { long: true })} · {formatMinRange(itinerary.startMin, itinerary.endMin)}
          </button>
        </div>

        <ol className="mt-4 space-y-3">
          {itinerary.steps.map((step, idx) => {
            const o = optionById.get(step.optionId);
            if (!o) return null;
            const meta = MODULE_META[step.module];
            return (
              <li
                key={step.optionId}
                className="flex items-center gap-3 rounded-xl bg-ink-50 p-3 ring-1 ring-ink-200/70"
              >
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-ink-900 text-xs font-semibold text-white">
                  {idx + 1}
                </span>
                <EventImage src={o.imageUrl} emoji={o.emoji ?? meta.emoji} className="size-12 shrink-0 rounded-lg" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-500">
                    <span className="font-semibold text-brand-600">
                      {formatMinRange(step.suggested.startMin, step.suggested.endMin)}
                    </span>
                    <span>· {meta.emoji} {meta.shortLabel}</span>
                    {step.kind === "fixed" && <Badge tone="neutral">Set time</Badge>}
                  </div>
                  <div className="truncate font-semibold text-ink-900">{o.title}</div>
                  {o.location && (
                    <div className="flex items-center gap-1 truncate text-xs text-ink-500">
                      <MapPin className="size-3 shrink-0" /> {o.location}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>

        <div className="mt-4 flex flex-wrap gap-1.5">
          {itinerary.reasons.map((reason) => (
            <Badge key={reason} tone={reason.startsWith("Everyone") ? "green" : "neutral"}>
              {reason}
            </Badge>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center">
            <div className="flex -space-x-1.5">
              {itinerary.attendees.map((n) => (
                <Avatar key={n} name={n} size="sm" ring />
              ))}
            </div>
            {itinerary.missing.length > 0 && (
              <span className="ml-2 text-xs text-ink-500">Missing {itinerary.missing.join(", ")}</span>
            )}
          </div>
          {isHost &&
            (locked ? (
              <Badge tone="green">Locked in ✓</Badge>
            ) : (
              <Button onClick={onLock} className="shadow-md">
                <Lock className="size-4" /> Review &amp; lock itinerary
              </Button>
            ))}
        </div>
      </div>
    </Card>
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
            {option.location && (
              <span className="flex items-center gap-1.5">
                <MapPin className="size-4" /> {option.location}
              </span>
            )}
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
