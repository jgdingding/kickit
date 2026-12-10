"use client";

import clsx from "clsx";
import { CalendarDays, Clock, Lock, MapPin, RotateCcw, SlidersHorizontal, Sparkles, Users } from "lucide-react";
import { useMemo } from "react";
import { Avatar, Badge, Button, Card, Chip, Select } from "@/components/ui";
import { MODULE_META, type HangoutModule } from "@/lib/modules";
import type { RecOutput, TimeWindow } from "@/lib/recommend";
import { dateRange, formatDate, formatMin, formatMinRange, SLOT_MIN, slotKey, timeToMin } from "@/lib/time";
import type { HangoutDTO, OptionDTO, ParticipantDTO } from "@/lib/types";

export type PlanExplorerState = {
  date: string;
  startMin: number;
  endMin: number;
  selectedByModule: Partial<Record<HangoutModule, string>>;
};

const QUICK_DURATIONS = [60, 90, 120, 180, 240];

function endLabel(min: number) {
  return min >= 1440 ? `${formatMin(min)} (+1d)` : formatMin(min);
}

/** Merge contiguous 30-min slots into readable ranges like "6:00–7:30 PM". */
function summarizeSlots(slots: number[]): string {
  if (!slots.length) return "";
  const ranges: [number, number][] = [];
  let start = slots[0];
  let prev = slots[0];
  for (let i = 1; i < slots.length; i++) {
    if (slots[i] === prev + SLOT_MIN) {
      prev = slots[i];
    } else {
      ranges.push([start, prev + SLOT_MIN]);
      start = slots[i];
      prev = slots[i];
    }
  }
  ranges.push([start, prev + SLOT_MIN]);
  return ranges.map(([a, b]) => formatMinRange(a, b)).join(", ");
}

export function PlanExplorer({
  data,
  rec,
  state,
  isLocked,
  isCustomized,
  onReset,
  onChange,
  isHost,
  onLock,
  onShowTime,
}: {
  data: HangoutDTO;
  rec: RecOutput;
  state: PlanExplorerState;
  isLocked?: boolean;
  isCustomized?: boolean;
  onReset?: () => void;
  onChange: (next: PlanExplorerState) => void;
  isHost: boolean;
  onLock: (optionIds: string[], slot: { date: string; startMin: number; endMin: number }) => void;
  onShowTime: (w: TimeWindow) => void;
}) {
  const h = data.hangout;
  const days = useMemo(() => dateRange(h.startDate, h.endDate), [h.startDate, h.endDate]);
  const startOptions = useMemo(() => {
    const out: number[] = [];
    for (let m = h.dayStartMin; m < h.dayEndMin; m += SLOT_MIN) out.push(m);
    if (!out.includes(state.startMin)) {
      out.push(state.startMin);
      out.sort((a, b) => a - b);
    }
    return out;
  }, [h.dayStartMin, h.dayEndMin, state.startMin]);

  const duration = Math.max(SLOT_MIN, state.endMin - state.startMin);
  const participantById = useMemo(() => new Map(data.participants.map((p) => [p.userId, p])), [data.participants]);

  // Quick best-time chips for the currently selected day
  const dayBestWindows = useMemo(
    () => rec.bestTimes.filter((w) => w.date === state.date),
    [rec.bestTimes, state.date],
  );

  // Live slot-by-slot & per-person availability breakdown for [state.startMin, state.endMin)
  const availability = useMemo(() => {
    const slots: { min: number; freeIds: string[] }[] = [];
    const from = Math.floor(state.startMin / SLOT_MIN) * SLOT_MIN;
    for (let m = from; m < state.endMin; m += SLOT_MIN) {
      if (m < h.dayStartMin || m >= h.dayEndMin) continue;
      slots.push({ min: m, freeIds: rec.heat.get(slotKey(state.date, m)) ?? [] });
    }

    const respondedSet = new Set(rec.responded);
    const notResponded = data.participants.filter((p) => !respondedSet.has(p.userId));
    const fullFree: ParticipantDTO[] = [];
    const partialFree: { person: ParticipantDTO; freeRange: string; count: number }[] = [];
    const busy: ParticipantDTO[] = [];

    for (const p of data.participants) {
      if (!respondedSet.has(p.userId)) continue;
      const freeMins = slots.filter((s) => s.freeIds.includes(p.userId)).map((s) => s.min);
      if (slots.length > 0 && freeMins.length === slots.length) {
        fullFree.push(p);
      } else if (freeMins.length > 0) {
        partialFree.push({ person: p, freeRange: summarizeSlots(freeMins), count: freeMins.length });
      } else {
        busy.push(p);
      }
    }

    partialFree.sort((a, b) => b.count - a.count);
    return { slots, fullFree, partialFree, busy, notResponded, outside: slots.length === 0 };
  }, [state.date, state.startMin, state.endMin, h.dayStartMin, h.dayEndMin, rec.heat, rec.responded, data.participants]);

  const optionsByModule = useMemo(() => {
    const map = new Map<HangoutModule, OptionDTO[]>();
    for (const m of h.modules) map.set(m, []);
    for (const o of data.options) {
      const target = map.has(o.module) ? o.module : h.modules[0];
      map.get(target)!.push(o);
    }
    return map;
  }, [h.modules, data.options]);

  const selectedOptions = useMemo(
    () =>
      h.modules
        .map((m) => {
          const oid = state.selectedByModule[m];
          return oid ? data.options.find((o) => o.id === oid) : undefined;
        })
        .filter((o): o is OptionDTO => Boolean(o)),
    [h.modules, state.selectedByModule, data.options],
  );

  const setTime = (patch: Partial<Pick<PlanExplorerState, "date" | "startMin" | "endMin">>) =>
    onChange({ ...state, ...patch });

  const selectOption = (mod: HangoutModule, optionId: string) => {
    const nextByMod = { ...state.selectedByModule, [mod]: optionId || undefined };
    const opt = optionId ? data.options.find((o) => o.id === optionId) : null;
    // If picking a fixed-time event/showtime and it's the only module (or matches hangout dates),
    // automatically jump to its time so you see exact attendance right away.
    if (opt?.date && opt.startTime && opt.date >= h.startDate && opt.date <= h.endDate && h.modules.length === 1) {
      const s = timeToMin(opt.startTime);
      let e = opt.endTime ? timeToMin(opt.endTime) : s + (opt.metadata?.runtimeMin ?? 120);
      if (e <= s) e += 1440;
      onChange({ date: opt.date, startMin: s, endMin: e, selectedByModule: nextByMod });
      return;
    }
    onChange({ ...state, selectedByModule: nextByMod });
  };

  const snapToOptionTime = (opt: OptionDTO) => {
    if (!opt.date || !opt.startTime) return;
    const s = timeToMin(opt.startTime);
    let e = opt.endTime ? timeToMin(opt.endTime) : s + (opt.metadata?.runtimeMin ?? 120);
    if (e <= s) e += 1440;
    setTime({ date: opt.date, startMin: s, endMin: e });
  };

  const summaryTitle = selectedOptions.length ? selectedOptions.map((o) => o.title).join(" + ") : "Time only (TBD)";
  const lockedIds = h.lockedOptionIds.length ? h.lockedOptionIds : h.lockedOptionId ? [h.lockedOptionId] : [];
  const selectedIds = selectedOptions.map((o) => o.id);
  const matchesCurrentLocked =
    Boolean(isLocked) &&
    state.date === h.lockedDate &&
    state.startMin === h.lockedStartMin &&
    state.endMin === h.lockedEndMin &&
    selectedIds.length === lockedIds.length &&
    selectedIds.every((id) => lockedIds.includes(id));

  return (
    <Card className="overflow-hidden">
      <div className="border-b border-ink-100 bg-ink-50/70 px-5 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 font-semibold text-ink-900">
              <SlidersHorizontal className="size-4 text-brand-600" />
              {isLocked ? "Explore & edit the plan" : "Explore & mix any time + plan"}
            </h2>
            <p className="text-xs text-ink-500">
              {isLocked
                ? "Inspect who's free for the locked plan, or test a different time or option."
                : "Test any day, time range, or option to see who's free and who wants to go."}
            </p>
          </div>
          <div className="flex items-center gap-1">
            {isCustomized && onReset && (
              <Button
                size="sm"
                variant="ghost"
                onClick={onReset}
                title={isLocked ? "Reset to locked plan" : "Reset to recommended plan"}
              >
                <RotateCcw className="size-3.5" /> Reset
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                onShowTime({
                  date: state.date,
                  startMin: state.startMin,
                  endMin: state.endMin,
                  attendees: availability.fullFree.map((p) => p.userId),
                  score: 0,
                })
              }
            >
              <CalendarDays className="size-3.5" /> View on When grid
            </Button>
          </div>
        </div>
      </div>

      <div className="grid gap-6 p-4 sm:p-5 lg:grid-cols-2">
        {/* Column 1: Pick any day & time -> live availability */}
        <div className="min-w-0 space-y-4">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink-500">
            <Clock className="size-3.5 text-brand-600" /> 1. Pick a time
          </div>

          {/* Day chips */}
          <div className="flex flex-wrap gap-1.5">
            {days.map((d) => (
              <Chip
                key={d}
                active={state.date === d}
                onClick={() => setTime({ date: d })}
                className="h-8 text-xs"
              >
                {formatDate(d)}
              </Chip>
            ))}
          </div>

          {/* Quick best-window shortcuts for this day */}
          {dayBestWindows.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-ink-500">Best on {formatDate(state.date)}:</span>
              {dayBestWindows.map((w) => (
                <button
                  key={`${w.startMin}-${w.endMin}`}
                  type="button"
                  onClick={() => setTime({ startMin: w.startMin, endMin: Math.min(w.endMin, w.startMin + Math.max(h.minDurationMin, 120)) })}
                  className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800 ring-1 ring-emerald-200 transition hover:bg-emerald-100"
                >
                  {formatMinRange(w.startMin, w.endMin)} ({w.attendees.length}/{rec.responded.length})
                </button>
              ))}
              {availability.notResponded.length > 0 && (
                <span className="text-[11px] text-ink-400">
                  ({availability.notResponded.length} waiting)
                </span>
              )}
            </div>
          )}

          {/* Start / End selects */}
          <div className="grid grid-cols-2 gap-2.5">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-ink-600">Starts</span>
              <Select
                value={state.startMin}
                onChange={(e) => {
                  const s = Number(e.target.value);
                  setTime({ startMin: s, endMin: s + duration });
                }}
                className="h-9 text-sm leading-9"
              >
                {startOptions.map((m) => (
                  <option key={m} value={m}>
                    {formatMin(m)}
                  </option>
                ))}
              </Select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-ink-600">Ends</span>
              <Select
                value={state.endMin}
                onChange={(e) => setTime({ endMin: Number(e.target.value) })}
                className="h-9 text-sm leading-9"
              >
                {Array.from({ length: 24 }, (_, i) => state.startMin + (i + 1) * SLOT_MIN).map((m) => (
                  <option key={m} value={m}>
                    {endLabel(m)}
                  </option>
                ))}
              </Select>
            </label>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {QUICK_DURATIONS.map((d) => (
              <Chip
                key={d}
                active={duration === d}
                onClick={() => setTime({ endMin: state.startMin + d })}
                className="h-7 px-2.5 text-xs"
              >
                {d % 60 ? `${d / 60}h` : `${d / 60} hr${d > 60 ? "s" : ""}`}
              </Chip>
            ))}
          </div>

          {/* Slot-by-slot mini bar */}
          {availability.slots.length > 0 && rec.responded.length > 0 && (
            <div>
              <div className="mb-1 flex items-center justify-between text-[11px] text-ink-500">
                <span>Slot-by-slot availability</span>
                <span>{formatMinRange(state.startMin, state.endMin)}</span>
              </div>
              <div className="flex gap-1 overflow-x-auto pb-0.5">
                {availability.slots.map((s) => {
                  const pct = s.freeIds.length / Math.max(rec.responded.length, 1);
                  const names = s.freeIds.map((uid) => participantById.get(uid)?.name ?? "?").join(", ");
                  return (
                    <div
                      key={s.min}
                      title={`${formatMin(s.min)}: ${s.freeIds.length}/${rec.responded.length} free${names ? ` (${names})` : ""}`}
                      className="flex min-w-6 flex-1 flex-col items-center gap-0.5"
                    >
                      <div
                        className={clsx(
                          "h-6 w-full rounded-md transition-colors",
                          pct === 1
                            ? "bg-emerald-500"
                            : pct >= 0.5
                              ? "bg-amber-400"
                              : pct > 0
                                ? "bg-amber-200"
                                : "bg-ink-200",
                        )}
                      />
                      <span className="text-[10px] tabular-nums text-ink-400">
                        {s.freeIds.length}/{rec.responded.length}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Who's free / partially free / busy */}
          <div className="space-y-2.5 rounded-xl bg-ink-50 p-3.5 ring-1 ring-ink-200/70">
            {availability.outside ? (
              <p className="text-sm text-ink-600">
                This time is outside the hangout&apos;s {formatMinRange(h.dayStartMin, h.dayEndMin)} availability grid.
              </p>
            ) : (
              <>
                <div>
                  <p className={clsx("flex items-center gap-1.5 text-sm font-semibold", availability.fullFree.length === rec.responded.length ? "text-emerald-700" : "text-ink-800")}>
                    <Users className="size-4" />
                    {availability.fullFree.length === rec.responded.length
                      ? `Everyone who responded is free (${availability.fullFree.length}/${rec.responded.length})`
                      : `${availability.fullFree.length} of ${rec.responded.length} free the whole time`}
                  </p>
                  {availability.fullFree.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {availability.fullFree.map((p) => (
                        <span
                          key={p.userId}
                          className="inline-flex items-center gap-1 rounded-full bg-emerald-100 py-0.5 pl-0.5 pr-2 text-xs font-medium text-emerald-900"
                        >
                          <Avatar name={p.name} seed={p.userId} src={p.avatarUrl} size="xs" /> {p.name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {availability.partialFree.length > 0 && (
                  <div>
                    <p className="text-xs font-medium text-amber-800">Partially free:</p>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {availability.partialFree.map(({ person: p, freeRange }) => (
                        <span
                          key={p.userId}
                          className="inline-flex items-center gap-1 rounded-full bg-amber-100 py-0.5 pl-0.5 pr-2 text-xs text-amber-900"
                        >
                          <Avatar name={p.name} seed={p.userId} src={p.avatarUrl} size="xs" />
                          <span>{p.name}</span>
                          <span className="opacity-75">({freeRange})</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {availability.busy.length > 0 && (
                  <div>
                    <p className="text-xs font-medium text-ink-500">Busy:</p>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {availability.busy.map((p) => (
                        <span
                          key={p.userId}
                          className="inline-flex items-center gap-1 rounded-full bg-ink-100 py-0.5 pl-0.5 pr-2 text-xs text-ink-400 line-through"
                        >
                          <Avatar name={p.name} seed={p.userId} src={p.avatarUrl} size="xs" /> {p.name}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {availability.notResponded.length > 0 && (
                  <p className="text-xs text-ink-400">
                    No availability yet: {availability.notResponded.map((p) => p.name).join(", ")}
                  </p>
                )}
              </>
            )}
          </div>
        </div>

        {/* Column 2: Pick any option(s) -> live preference breakdown */}
        <div className="min-w-0 space-y-4">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink-500">
            <Sparkles className="size-3.5 text-brand-600" /> 2. Pick {h.modules.length > 1 ? "options" : "an option"} &amp; see preferences
          </div>

          {data.options.length === 0 ? (
            <p className="rounded-xl bg-ink-50 p-4 text-sm text-ink-500 ring-1 ring-ink-200/70">
              No options added yet. Add ideas on the <b>What</b> tab to compare everyone&apos;s votes here.
            </p>
          ) : (
            <div className="space-y-4">
              {h.modules.map((mod) => {
                const meta = MODULE_META[mod];
                const list = optionsByModule.get(mod) ?? [];
                const selectedId = state.selectedByModule[mod] ?? "";
                const opt = selectedId ? data.options.find((o) => o.id === selectedId) : null;
                const score = opt ? rec.optionScores.get(opt.id) : null;

                const loves = opt
                  ? opt.votes.filter((v) => v.value === 2).map((v) => participantById.get(v.userId)).filter(Boolean)
                  : [];
                const oks = opt
                  ? opt.votes.filter((v) => v.value === 1).map((v) => participantById.get(v.userId)).filter(Boolean)
                  : [];
                const nopes = opt
                  ? opt.votes.filter((v) => v.value === -2).map((v) => participantById.get(v.userId)).filter(Boolean)
                  : [];
                const votedIds = new Set(opt?.votes.map((v) => v.userId) ?? []);
                const unvoted = opt ? data.participants.filter((p) => !votedIds.has(p.userId)) : [];

                const hasFixedTime = Boolean(opt?.date && opt?.startTime);
                const timeDiffers =
                  hasFixedTime &&
                  (opt!.date !== state.date || timeToMin(opt!.startTime!) !== state.startMin);

                return (
                  <div key={mod} className="space-y-2">
                    <label className="block">
                      <span className="mb-1 block text-xs font-medium text-ink-600">
                        {meta.emoji} {meta.sectionTitle}
                      </span>
                      <Select
                        value={selectedId}
                        onChange={(e) => selectOption(mod, e.target.value)}
                        className="h-10 text-sm leading-10"
                      >
                        <option value="">None / TBD</option>
                        {list.map((o) => {
                          const s = rec.optionScores.get(o.id);
                          const suffix = s?.vetoed
                            ? " (Vetoed)"
                            : s
                              ? ` (${s.loves.length}😍 ${s.oks.length}👍${s.nopes.length ? ` ${s.nopes.length}🙅` : ""})`
                              : "";
                          return (
                            <option key={o.id} value={o.id}>
                              {o.emoji ? `${o.emoji} ` : ""}
                              {o.title}
                              {suffix}
                            </option>
                          );
                        })}
                      </Select>
                    </label>

                    {opt && (
                      <div className="space-y-2 rounded-xl bg-ink-50 p-3 ring-1 ring-ink-200/70">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-ink-600">
                            {opt.location && (
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="size-3" /> {opt.location}
                              </span>
                            )}
                            {(opt.isFree || opt.priceText) && (
                              <span className="font-medium text-ink-700">{opt.isFree ? "Free" : opt.priceText}</span>
                            )}
                            {score?.vetoed && <Badge tone="neutral" className="bg-red-100 text-red-700">Majority nope</Badge>}
                          </div>
                          {timeDiffers && (
                            <button
                              type="button"
                              onClick={() => snapToOptionTime(opt)}
                              className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-medium text-brand-700 ring-1 ring-brand-200 hover:bg-brand-100"
                            >
                              Match time ({formatDate(opt.date!)} · {formatMin(timeToMin(opt.startTime!))})
                            </button>
                          )}
                        </div>

                        <div className="space-y-1.5 text-xs">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="w-14 shrink-0 font-medium text-ink-600">😍 Love</span>
                            {loves.length ? (
                              loves.map((p) => (
                                <span
                                  key={p!.userId}
                                  className="inline-flex items-center gap-1 rounded-full bg-brand-100 py-0.5 pl-0.5 pr-2 font-medium text-brand-800"
                                >
                                  <Avatar name={p!.name} seed={p!.userId} src={p!.avatarUrl} size="xs" /> {p!.name}
                                </span>
                              ))
                            ) : (
                              <span className="text-ink-400">None yet</span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="w-14 shrink-0 font-medium text-ink-600">👍 OK</span>
                            {oks.length ? (
                              oks.map((p) => (
                                <span
                                  key={p!.userId}
                                  className="inline-flex items-center gap-1 rounded-full bg-white py-0.5 pl-0.5 pr-2 text-ink-700 ring-1 ring-ink-200"
                                >
                                  <Avatar name={p!.name} seed={p!.userId} src={p!.avatarUrl} size="xs" /> {p!.name}
                                </span>
                              ))
                            ) : (
                              <span className="text-ink-400">None yet</span>
                            )}
                          </div>

                          {nopes.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="w-14 shrink-0 font-medium text-red-700">🙅 Nope</span>
                              {nopes.map((p) => (
                                <span
                                  key={p!.userId}
                                  className="inline-flex items-center gap-1 rounded-full bg-red-100 py-0.5 pl-0.5 pr-2 font-medium text-red-800"
                                >
                                  <Avatar name={p!.name} seed={p!.userId} src={p!.avatarUrl} size="xs" /> {p!.name}
                                </span>
                              ))}
                            </div>
                          )}

                          {unvoted.length > 0 && (
                            <p className="pt-0.5 text-[11px] text-ink-400">
                              Haven&apos;t voted: {unvoted.map((p) => p.name).join(", ")}
                            </p>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Footer summary + host lock */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink-100 bg-ink-50/50 px-4 py-3.5 sm:px-5">
        <div className="min-w-0 text-sm">
          <div className="truncate font-semibold text-ink-900">{summaryTitle}</div>
          <div className="text-xs text-ink-500">
            {formatDate(state.date, { long: true })} · {formatMinRange(state.startMin, state.endMin)}
            {!availability.outside &&
              (availability.notResponded.length > 0
                ? ` · ${availability.fullFree.length}/${rec.responded.length} responded free (${availability.notResponded.length} waiting)`
                : ` · ${availability.fullFree.length}/${rec.responded.length} free`)}
          </div>
        </div>
        {isHost &&
          (matchesCurrentLocked ? (
            <Badge tone="green">Current locked plan ✓</Badge>
          ) : (
            <Button
              size="sm"
              onClick={() =>
                onLock(
                  selectedIds,
                  { date: state.date, startMin: state.startMin, endMin: state.endMin },
                )
              }
            >
              <Lock className="size-3.5" /> {isLocked ? "Update locked plan" : "Lock this plan"}
            </Button>
          ))}
      </div>
    </Card>
  );
}
