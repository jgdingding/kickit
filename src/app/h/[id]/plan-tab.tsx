"use client";

import clsx from "clsx";
import { CalendarDays, ChevronDown, Clock, Lock, MapPin, Sparkles, Trophy, Users } from "lucide-react";
import { useMemo, useRef, useState } from "react";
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
  const isLocked =
    h.status === "locked" && h.lockedDate != null && h.lockedStartMin != null && h.lockedEndMin != null;
  const lockedIds = useMemo(
    () => (h.lockedOptionIds.length ? h.lockedOptionIds : h.lockedOptionId ? [h.lockedOptionId] : []),
    [h.lockedOptionIds, h.lockedOptionId],
  );
  const optionById = new Map(data.options.map((o) => [o.id, o]));
  const total = data.participants.length;
  const responded = rec.responded.length;
  const [draft, setDraft] = useState<LockDraft | null>(null);
  const [showSuggestedItinerary, setShowSuggestedItinerary] = useState(false);
  const explorerRef = useRef<HTMLDivElement>(null);
  const names = new Map(data.participants.map((p) => [p.userId, p.name]));

  const defaultExplorer = useMemo<PlanExplorerState>(() => {
    // When locked, start the explorer on the currently locked plan so everyone can inspect attendance/votes or tweak it.
    if (isLocked && h.lockedDate && h.lockedStartMin != null && h.lockedEndMin != null) {
      const selectedByModule: Partial<Record<HangoutModule, string>> = {};
      for (const oid of lockedIds) {
        const opt = data.options.find((o) => o.id === oid);
        if (opt) selectedByModule[opt.module] = opt.id;
      }
      return {
        date: h.lockedDate,
        startMin: h.lockedStartMin,
        endMin: h.lockedEndMin,
        selectedByModule,
      };
    }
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
  }, [isLocked, h.lockedDate, h.lockedStartMin, h.lockedEndMin, lockedIds, isCombined, rec, h.modules, h.startDate, h.dayStartMin, h.dayEndMin, h.minDurationMin, data.options]);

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
    explorerRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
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
        onChangeExplorer(null);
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
  const standaloneList = isLocked ? rec.recommendations : rest;
  const isSameAsLocked = (optionId: string, slot: { date: string; startMin: number; endMin: number }) =>
    isLocked &&
    lockedIds.length === 1 &&
    lockedIds[0] === optionId &&
    h.lockedDate === slot.date &&
    h.lockedStartMin === slot.startMin &&
    h.lockedEndMin === slot.endMin;
  const isOptionLocked = (optionId: string) => isLocked && lockedIds.includes(optionId);
  const pairedMatchesLocked = Boolean(
    isLocked &&
      paired &&
      paired.steps.length === lockedIds.length &&
      paired.steps.every((s) => lockedIds.includes(s.optionId)) &&
      h.lockedDate === paired.date &&
      h.lockedStartMin === paired.startMin &&
      h.lockedEndMin === paired.endMin,
  );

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

      {/* When open: lead with Top Pick / Recommended Itinerary hero card. When locked: the green LockedBanner above is the hero, so lead with PlanExplorer instead. */}
      {!isLocked &&
        (paired ? (
          <PairedItineraryCard
            itinerary={paired}
            optionById={optionById}
            isHost={isHost}
            locked={false}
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
            locked={false}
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
        ))}

      {/* Flexible interactive Plan explorer: pick any time + any option(s) */}
      <div ref={explorerRef} className="scroll-mt-36">
        <PlanExplorer
          data={data}
          rec={rec}
          state={explorer}
          isLocked={isLocked}
          isCustomized={Boolean(customExplorer)}
          onReset={() => onChangeExplorer(null)}
          onChange={onChangeExplorer}
          isHost={isHost}
          onLock={(optionIds, slot) => lock(optionIds[0] ?? null, slot, optionIds)}
          onShowTime={showTime}
        />
      </div>

      {/* When locked & combined: keep the algorithm's suggested itinerary tucked into a clean collapsible toggle */}
      {isLocked && paired && (
        <section className="min-w-0">
          <button
            type="button"
            onClick={() => setShowSuggestedItinerary((v) => !v)}
            className="flex w-full items-center justify-between gap-2 rounded-2xl bg-white px-4 py-3 text-left text-sm font-semibold text-ink-700 ring-1 ring-ink-200/70 transition hover:bg-ink-50"
          >
            <span className="flex min-w-0 items-center gap-2">
              <Sparkles className="size-4 shrink-0 text-brand-500" />
              <span className="truncate">Suggested itinerary</span>
              {pairedMatchesLocked ? (
                <Badge tone="green">Locked</Badge>
              ) : (
                <Badge tone="brand">Alternative</Badge>
              )}
            </span>
            <ChevronDown
              className={clsx("size-4 shrink-0 text-ink-400 transition-transform", showSuggestedItinerary && "rotate-180")}
            />
          </button>
          {showSuggestedItinerary && (
            <div className="mt-3">
              <PairedItineraryCard
                itinerary={paired}
                optionById={optionById}
                isHost={isHost}
                locked={pairedMatchesLocked}
                compact
                onTry={() => {
                  const selectedByModule: Partial<Record<HangoutModule, string>> = {};
                  for (const s of paired.steps) selectedByModule[s.module] = s.optionId;
                  tryInExplorer({
                    date: paired.date,
                    startMin: paired.startMin,
                    endMin: paired.endMin,
                    selectedByModule,
                  });
                }}
                onLock={() =>
                  lock(
                    paired.steps[0].optionId,
                    { date: paired.date, startMin: paired.startMin, endMin: paired.endMin },
                    paired.steps.map((s) => s.optionId),
                  )
                }
                onShowTime={() => showTime(paired.window)}
              />
            </div>
          )}
        </section>
      )}

      {/* Per-module breakdown when combined */}
      {isCombined && rec.recommendations.length > 0 && (
        <div className="grid gap-6 lg:grid-cols-2">
          {h.modules.map((mod) => {
            const meta = MODULE_META[mod];
            const list = rec.recommendationsByModule[mod] ?? [];
            return (
              <section key={mod} className="min-w-0">
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                  <h3 className="flex items-center gap-1.5 font-semibold">
                    <span>{meta.emoji}</span> Top {meta.shortLabel.toLowerCase()} picks
                  </h3>
                  <span className="text-xs text-ink-400">Click to preview above</span>
                </div>
                {list.length === 0 ? (
                  <p className="rounded-2xl bg-white p-4 text-sm text-ink-500 ring-1 ring-ink-200/70">
                    No {meta.shortLabel.toLowerCase()} options fit a shared time yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {list.slice(0, 4).map((r, i) => {
                      const o = optionById.get(r.optionId)!;
                      const inExplorer = explorer.selectedByModule[mod] === o.id;
                      const alreadyLocked = isOptionLocked(r.optionId);
                      return (
                        <div
                          key={r.optionId}
                          className={clsx(
                            "flex min-w-0 items-center gap-2 rounded-2xl p-2 shadow-card transition",
                            inExplorer
                              ? "bg-brand-50/70 ring-2 ring-brand-500"
                              : "bg-white ring-1 ring-ink-200/60 hover:bg-ink-50/70 hover:ring-brand-300",
                          )}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              // In combined hangouts, swap only this module's option without shrinking a multi-stop time window.
                              const hasOtherModuleSelected = Object.entries(explorer.selectedByModule).some(
                                ([m, oid]) => m !== mod && Boolean(oid),
                              );
                              if (hasOtherModuleSelected && r.kind !== "fixed") {
                                tryInExplorer({}, mod, o.id);
                              } else {
                                tryInExplorer(
                                  { date: r.suggested.date, startMin: r.suggested.startMin, endMin: r.suggested.endMin },
                                  mod,
                                  o.id,
                                );
                              }
                            }}
                            className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl p-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 sm:gap-3"
                            title="Load into explorer above"
                          >
                            <span className="w-4 shrink-0 text-center text-sm font-semibold text-ink-400 sm:w-5">{i + 1}</span>
                            <EventImage src={o.imageUrl} emoji={o.emoji ?? meta.emoji} className="size-10 shrink-0 rounded-lg sm:size-11" />
                            <span className="min-w-0 flex-1">
                              <span className="flex flex-wrap items-center gap-1.5">
                                <span className="truncate text-sm font-semibold text-ink-900">{o.title}</span>
                                {inExplorer && <Badge tone="brand">Previewing</Badge>}
                              </span>
                              <span className="block truncate text-xs text-ink-500">
                                {formatDate(r.suggested.date)} · {formatMinRange(r.suggested.startMin, r.suggested.endMin)} · {r.reasons[0]}
                              </span>
                            </span>
                          </button>
                          {isHost &&
                            (alreadyLocked ? (
                              <Badge tone="green" className="mr-1 shrink-0">Locked</Badge>
                            ) : (
                              <Button size="sm" variant="secondary" className="mr-1 shrink-0" onClick={() => lock(r.optionId, r.suggested)}>
                                <Lock className="size-3.5" />
                                <span>{isLocked ? "Switch" : "Lock"}</span>
                              </Button>
                            ))}
                        </div>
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
        {!isCombined && standaloneList.length > 0 && (
          <section className="min-w-0">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
              <h3 className="font-semibold">{isLocked ? "Suggested picks" : "Runners-up"}</h3>
              <span className="text-xs text-ink-400">Click to preview above</span>
            </div>
            <div className="space-y-2">
              {standaloneList.slice(0, isLocked ? 7 : 6).map((r, i) => {
                const o = optionById.get(r.optionId)!;
                const rank = isLocked ? i + 1 : i + 2;
                const matchesLockedPick = isSameAsLocked(r.optionId, r.suggested);
                const sameOptionDifferentTime = !matchesLockedPick && isOptionLocked(r.optionId);
                const inExplorer = explorer.selectedByModule[r.module] === o.id;
                return (
                  <div
                    key={r.optionId}
                    className={clsx(
                      "flex min-w-0 items-center gap-2 rounded-2xl p-2 shadow-card transition",
                      inExplorer
                        ? "bg-brand-50/70 ring-2 ring-brand-500"
                        : "bg-white ring-1 ring-ink-200/60 hover:bg-ink-50/70 hover:ring-brand-300",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        tryInExplorer(
                          { date: r.suggested.date, startMin: r.suggested.startMin, endMin: r.suggested.endMin },
                          r.module,
                          o.id,
                        )
                      }
                      className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl p-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 sm:gap-3"
                      title="Load into explorer above"
                    >
                      <span className="w-4 shrink-0 text-center text-sm font-semibold text-ink-400 sm:w-5">{rank}</span>
                      <EventImage src={o.imageUrl} emoji={o.emoji ?? "✨"} className="size-10 shrink-0 rounded-lg sm:size-11" />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-semibold text-ink-900">{o.title}</span>
                          {inExplorer && <Badge tone="brand">Previewing</Badge>}
                          {isLocked && i === 0 && !inExplorer && <Badge tone="neutral">Top suggestion</Badge>}
                        </span>
                        <span className="block truncate text-xs text-ink-500">
                          {formatDate(r.suggested.date)} · {formatMinRange(r.suggested.startMin, r.suggested.endMin)} · {r.reasons[0]}
                        </span>
                      </span>
                    </button>
                    {isHost &&
                      (matchesLockedPick ? (
                        <Badge tone="green" className="mr-1 shrink-0">Locked</Badge>
                      ) : (
                        <Button size="sm" variant="secondary" className="mr-1 shrink-0" onClick={() => lock(r.optionId, r.suggested)}>
                          <Lock className="size-3.5" />
                          <span>
                            {sameOptionDifferentTime ? "Use time" : isLocked ? "Switch" : "Lock"}
                          </span>
                        </Button>
                      ))}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        <section className={clsx("min-w-0", isCombined && "lg:col-span-2")}>
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
            <h3 className="font-semibold">Best times</h3>
            {rec.bestTimes.length > 0 && <span className="text-xs text-ink-400">Click to preview above</span>}
          </div>
          {rec.bestTimes.length === 0 ? (
            <p className="rounded-2xl bg-white p-4 text-sm text-ink-500 ring-1 ring-ink-200/70">
              No window of {h.minDurationMin / 60}h+ works for enough people yet.
            </p>
          ) : (
            <div className={isCombined ? "grid gap-2 sm:grid-cols-2" : "space-y-2"}>
              {rec.bestTimes.map((w) => {
                const everyone = w.attendees.length === responded;
                const key = `t-${w.date}-${w.startMin}-${w.attendees.length}`;
                const targetEnd = Math.min(w.endMin, w.startMin + Math.max(h.minDurationMin, 120));
                const inExplorer = explorer.date === w.date && explorer.startMin === w.startMin;
                return (
                  <div
                    key={key}
                    className={clsx(
                      "flex min-w-0 items-center gap-2 rounded-2xl p-2 shadow-card transition",
                      inExplorer
                        ? "bg-brand-50/70 ring-2 ring-brand-500"
                        : "bg-white ring-1 ring-ink-200/60 hover:bg-ink-50/70 hover:ring-brand-300",
                    )}
                  >
                    <button
                      type="button"
                      className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl p-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 sm:gap-3"
                      onClick={() =>
                        tryInExplorer({
                          date: w.date,
                          startMin: w.startMin,
                          endMin: targetEnd,
                        })
                      }
                      title="Load this time into explorer above"
                    >
                      <span className="flex size-10 shrink-0 flex-col items-center justify-center rounded-lg bg-ink-900 text-white sm:size-11">
                        <span className="text-[10px] uppercase leading-none">{formatDate(w.date).slice(0, 3)}</span>
                        <span className="text-base font-semibold leading-tight">{Number(w.date.slice(8))}</span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-semibold text-ink-900">{formatMinRange(w.startMin, w.endMin)}</span>
                          {inExplorer && <Badge tone="brand">Previewing</Badge>}
                        </span>
                        <span className="flex items-center gap-1 truncate text-xs text-ink-500">
                          {everyone ? (
                            <Badge tone="green">
                              {total > responded ? `All ${responded} responded` : "Everyone"}
                            </Badge>
                          ) : (
                            <span className="truncate">
                              {w.attendees.length}/{responded}: {w.attendees.map((a) => names.get(a)).join(", ")}
                            </span>
                          )}
                        </span>
                      </span>
                    </button>
                    {isHost && (
                      <Button
                        size="sm"
                        variant="secondary"
                        className="mr-1 shrink-0"
                        onClick={() =>
                          lock(null, {
                            date: w.date,
                            startMin: w.startMin,
                            endMin: targetEnd,
                          })
                        }
                        title={isLocked ? "Switch to this time (activity TBD)" : "Lock this time only (activity TBD)"}
                      >
                        <Lock className="size-3.5" />
                        <span>{isLocked ? "Switch" : "Lock"}</span>
                      </Button>
                    )}
                  </div>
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
      {!isHost && !isLocked && <p className="text-center text-xs text-ink-400">The host can lock in a plan once everyone&apos;s weighed in.</p>}
    </div>
  );
}

function PairedItineraryCard({
  itinerary,
  optionById,
  isHost,
  locked,
  compact,
  onTry,
  onLock,
  onShowTime,
}: {
  itinerary: PairedItinerary;
  optionById: Map<string, OptionDTO>;
  isHost: boolean;
  locked: boolean;
  compact?: boolean;
  onTry?: () => void;
  onLock: () => void;
  onShowTime: () => void;
}) {
  return (
    <Card className="overflow-hidden">
      <div className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {!compact && (
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-brand-600">
              <Sparkles className="size-4" /> Recommended itinerary
            </div>
          )}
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
          <div className="flex flex-wrap items-center gap-2">
            {onTry && (
              <Button size="sm" variant="ghost" onClick={onTry}>
                Preview above
              </Button>
            )}
            {isHost &&
              (locked ? (
                <Badge tone="green">Locked in ✓</Badge>
              ) : compact ? (
                <Button size="sm" variant="secondary" onClick={onLock}>
                  <Lock className="size-3.5" /> Switch to itinerary
                </Button>
              ) : (
                <Button onClick={onLock} className="shadow-md">
                  <Lock className="size-4" /> Review &amp; lock itinerary
                </Button>
              ))}
          </div>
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
