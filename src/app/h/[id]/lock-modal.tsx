"use client";

import clsx from "clsx";
import { Lock } from "lucide-react";
import { useMemo, useState } from "react";
import { Avatar, Button, Chip, Field, Modal, Select, useToast } from "@/components/ui";
import { api } from "@/lib/client";
import { MODULE_META, type HangoutModule } from "@/lib/modules";
import type { RecOutput } from "@/lib/recommend";
import { dateRange, formatDate, formatMin, SLOT_MIN, slotKey, timeToMin } from "@/lib/time";
import type { HangoutDTO } from "@/lib/types";

export type LockDraft = {
  optionId: string | null;
  optionIds?: string[];
  date: string;
  startMin: number;
  endMin: number;
};

const START_OPTIONS = Array.from({ length: 48 }, (_, i) => i * SLOT_MIN);
const DURATIONS = [60, 90, 120, 180, 240, 300];

function endLabel(min: number) {
  return min >= 1440 ? `${formatMin(min)} (next day)` : formatMin(min);
}

/**
 * Host-only: confirm or adjust the plan before locking it in.
 * Supports locking either a single option or one option per active module in combined hangouts.
 */
export function LockModal({
  open,
  onClose,
  data,
  rec,
  initial,
  onLocked,
}: {
  open: boolean;
  onClose: () => void;
  data: HangoutDTO;
  rec: RecOutput;
  initial: LockDraft;
  onLocked: () => void;
}) {
  const h = data.hangout;
  const toast = useToast();
  const isCombined = h.modules.length > 1;
  const lockable = data.options.filter((o) => !rec.optionScores.get(o.id)?.vetoed);

  // Initialize per-module selections for combined hangouts
  const initialSelectedMap = useMemo(() => {
    const map: Partial<Record<HangoutModule, string>> = {};
    const ids = initial.optionIds?.length ? initial.optionIds : initial.optionId ? [initial.optionId] : [];
    for (const id of ids) {
      const opt = data.options.find((o) => o.id === id);
      if (opt) map[opt.module] = opt.id;
    }
    return map;
  }, [initial.optionId, initial.optionIds, data.options]);

  const [draft, setDraft] = useState<LockDraft>(initial);
  const [byModule, setByModule] = useState<Partial<Record<HangoutModule, string>>>(initialSelectedMap);
  const [busy, setBusy] = useState(false);
  const days = dateRange(h.startDate, h.endDate);
  const set = (patch: Partial<LockDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const duration = draft.endMin - draft.startMin;

  const chosenOptionIds = isCombined
    ? h.modules.map((m) => byModule[m]).filter((id): id is string => Boolean(id))
    : draft.optionId
      ? [draft.optionId]
      : [];

  const chosenOptions = chosenOptionIds
    .map((id) => data.options.find((o) => o.id === id))
    .filter((o): o is NonNullable<typeof o> => Boolean(o));

  const { free, busyPeople, outside } = useMemo(() => {
    const names = new Map(data.participants.map((p) => [p.userId, p.name]));
    const slots: Set<string>[] = [];
    for (let m = Math.floor(draft.startMin / SLOT_MIN) * SLOT_MIN; m < draft.endMin; m += SLOT_MIN) {
      if (m < h.dayStartMin || m >= h.dayEndMin) continue;
      slots.push(new Set(rec.heat.get(slotKey(draft.date, m)) ?? []));
    }
    const freeIds = slots.length ? rec.responded.filter((id) => slots.every((s) => s.has(id))) : [];
    return {
      free: freeIds.map((id) => ({ id, name: names.get(id) ?? "?" })),
      busyPeople: rec.responded.filter((id) => !freeIds.includes(id)).map((id) => ({ id, name: names.get(id) ?? "?" })),
      outside: slots.length === 0,
    };
  }, [draft, rec, data.participants, h.dayStartMin, h.dayEndMin]);

  const save = async () => {
    setBusy(true);
    try {
      await api("PATCH", `/api/hangouts/${h.id}`, {
        lock: {
          optionId: chosenOptionIds[0] ?? null,
          optionIds: chosenOptionIds,
          date: draft.date,
          startMin: draft.startMin,
          endMin: draft.endMin,
        },
      });
      toast("Locked in! 🎉 Everyone will see the plan.");
      onLocked();
      onClose();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Lock in the plan"
      footer={
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm text-ink-500">
            {formatDate(draft.date)} · {formatMin(draft.startMin)}–{endLabel(draft.endMin)}
          </span>
          <Button onClick={save} loading={busy} disabled={duration <= 0}>
            <Lock className="size-4" /> Lock it in
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        {isCombined ? (
          <div className="space-y-3">
            {h.modules.map((m) => {
              const meta = MODULE_META[m];
              const modOptions = lockable.filter((o) => o.module === m);
              return (
                <Field key={m} label={`${meta.emoji} ${meta.sectionTitle}`}>
                  <Select
                    value={byModule[m] ?? ""}
                    onChange={(e) => setByModule((prev) => ({ ...prev, [m]: e.target.value || undefined }))}
                  >
                    <option value="">None / TBD</option>
                    {modOptions.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.emoji ? `${o.emoji} ` : ""}
                        {o.title}
                        {o.startTime ? ` (${formatMin(timeToMin(o.startTime))})` : ""}
                      </option>
                    ))}
                  </Select>
                </Field>
              );
            })}
          </div>
        ) : (
          <Field label={MODULE_META[h.modules[0]].sectionTitle}>
            <Select value={draft.optionId ?? ""} onChange={(e) => set({ optionId: e.target.value || null })}>
              <option value="">Just the time (TBD)</option>
              {lockable.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.emoji ? `${o.emoji} ` : ""}
                  {o.title}
                </option>
              ))}
            </Select>
          </Field>
        )}

        {chosenOptions.map(
          (opt) =>
            opt.date &&
            opt.startTime && (
              <p key={opt.id} className="-mt-3 text-xs text-amber-700">
                Heads up: <b>{opt.title}</b> starts {formatDate(opt.date)} at {formatMin(timeToMin(opt.startTime))}.
              </p>
            ),
        )}

        <div>
          <span className="mb-1.5 block text-sm font-medium text-ink-700">Day</span>
          <div className="flex flex-wrap gap-2">
            {days.map((d) => (
              <Chip key={d} active={draft.date === d} onClick={() => set({ date: d })} className="h-8 text-xs">
                {formatDate(d)}
              </Chip>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Starts">
            <Select
              value={draft.startMin}
              onChange={(e) => {
                const start = Number(e.target.value);
                set({ startMin: start, endMin: start + Math.max(duration, SLOT_MIN) });
              }}
            >
              {START_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {formatMin(m)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Ends">
            <Select value={draft.endMin} onChange={(e) => set({ endMin: Number(e.target.value) })}>
              {Array.from({ length: 24 }, (_, i) => draft.startMin + (i + 1) * SLOT_MIN).map((m) => (
                <option key={m} value={m}>
                  {endLabel(m)}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="flex flex-wrap gap-2">
          {DURATIONS.map((d) => (
            <Chip key={d} active={duration === d} onClick={() => set({ endMin: draft.startMin + d })} className="h-8 text-xs">
              {d % 60 ? `${d / 60}h` : `${d / 60} hr${d > 60 ? "s" : ""}`}
            </Chip>
          ))}
        </div>

        <div className="rounded-xl bg-ink-50 p-3 ring-1 ring-ink-200/70">
          {outside ? (
            <p className="text-sm text-ink-600">This is outside the hours people marked, so we can&apos;t tell who&apos;s free.</p>
          ) : (
            <>
              <p className={clsx("text-sm font-medium", busyPeople.length ? "text-ink-800" : "text-emerald-700")}>
                {busyPeople.length === 0
                  ? `Everyone who responded is free (${free.length})`
                  : `${free.length} of ${rec.responded.length} free the whole time`}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {free.map((p) => (
                  <span key={p.id} className="inline-flex items-center gap-1 rounded-full bg-emerald-100 py-0.5 pl-0.5 pr-2 text-xs text-emerald-900">
                    <Avatar name={p.name} seed={p.id} size="xs" /> {p.name}
                  </span>
                ))}
                {busyPeople.map((p) => (
                  <span key={p.id} className="inline-flex items-center gap-1 rounded-full bg-ink-100 py-0.5 pl-0.5 pr-2 text-xs text-ink-400 line-through">
                    <Avatar name={p.name} seed={p.id} size="xs" /> {p.name}
                  </span>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
