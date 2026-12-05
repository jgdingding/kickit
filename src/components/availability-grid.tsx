"use client";

import clsx from "clsx";
import { useCallback, useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/ui";
import { formatDate, formatMin, formatMonthDay, slotKey, weekdayShort } from "@/lib/time";

type Highlight = { date: string; startMin: number; endMin: number } | null;

type Props = {
  days: string[];
  mins: number[];
  mode: "mine" | "group";
  /** My selected slot keys. */
  value: Set<string>;
  onCommit?: (next: Set<string>) => void;
  /** slotKey -> userIds free */
  heat: Map<string, string[]>;
  /** Everyone who has responded (userId -> name). */
  people: Map<string, string>;
  highlight?: Highlight;
};

/**
 * When2Meet-style grid. In "mine" mode, press and drag to paint a rectangle
 * (the first cell decides whether you're adding or erasing). Works with mouse and touch.
 * In "group" mode it's a heatmap; tap/hover a cell to see who's free.
 */
export function AvailabilityGrid({ days, mins, mode, value, onCommit, heat, people, highlight }: Props) {
  const [draft, setDraftState] = useState<Set<string> | null>(null);
  const draftRef = useRef<Set<string> | null>(null);
  const setDraft = (next: Set<string> | null) => {
    draftRef.current = next;
    setDraftState(next);
  };
  const [selected, setSelected] = useState<string | null>(null);
  const drag = useRef<{ d: number; m: number; add: boolean; base: Set<string>; last: string } | null>(null);
  const shown = draft ?? value;
  const total = people.size;

  const apply = useCallback(
    (d: number, m: number) => {
      const s = drag.current;
      if (!s) return;
      const sig = `${d}:${m}`;
      if (s.last === sig) return;
      s.last = sig;
      const next = new Set(s.base);
      const [d0, d1] = [Math.min(s.d, d), Math.max(s.d, d)];
      const [m0, m1] = [Math.min(s.m, m), Math.max(s.m, m)];
      for (let di = d0; di <= d1; di++)
        for (let mi = m0; mi <= m1; mi++) {
          const k = slotKey(days[di], mins[mi]);
          if (s.add) next.add(k);
          else next.delete(k);
        }
      setDraft(next);
    },
    [days, mins],
  );

  useEffect(() => {
    if (mode !== "mine") return;
    const onMove = (e: PointerEvent) => {
      if (!drag.current) return;
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-cell]");
      if (!el) return;
      apply(Number(el.dataset.d), Number(el.dataset.m));
    };
    const onUp = () => {
      if (!drag.current) return;
      drag.current = null;
      const cur = draftRef.current;
      setDraft(null);
      if (cur) onCommit?.(cur);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [mode, apply, onCommit]);

  const startDrag = (e: React.PointerEvent, d: number, m: number) => {
    if (mode !== "mine") return;
    e.preventDefault();
    const k = slotKey(days[d], mins[m]);
    drag.current = { d, m, add: !value.has(k), base: new Set(value), last: "" };
    apply(d, m);
  };

  const toggleDay = (d: number) => {
    if (mode !== "mine") return;
    const keys = mins.map((m) => slotKey(days[d], m));
    const allOn = keys.every((k) => value.has(k));
    const next = new Set(value);
    keys.forEach((k) => (allOn ? next.delete(k) : next.add(k)));
    onCommit?.(next);
  };

  const inHighlight = (date: string, m: number) =>
    !!highlight && highlight.date === date && m >= highlight.startMin && m < highlight.endMin;

  const selFree = selected ? (heat.get(selected) ?? []) : [];
  const selInfo = selected
    ? (() => {
        const [date, t] = selected.split("T");
        const [h, mm] = t.split(":").map(Number);
        return `${formatDate(date)} · ${formatMin(h * 60 + mm)}`;
      })()
    : null;

  return (
    <div className="select-none">
      {mode === "group" && (
        <div className="mb-3 min-h-16 rounded-xl bg-ink-50 px-3 py-2.5 ring-1 ring-ink-200/70">
          {selected ? (
            <div>
              <div className="text-sm font-semibold text-ink-900">
                {selInfo}{" "}
                <span className="font-normal text-ink-500">
                  · {selFree.length} of {total} free
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {[...people.entries()].map(([id, name]) => {
                  const free = selFree.includes(id);
                  return (
                    <span
                      key={id}
                      className={clsx(
                        "inline-flex items-center gap-1 rounded-full py-0.5 pl-0.5 pr-2 text-xs",
                        free ? "bg-emerald-100 text-emerald-900" : "bg-ink-100 text-ink-400 line-through",
                      )}
                    >
                      <Avatar name={name} seed={id} size="xs" />
                      {name}
                    </span>
                  );
                })}
              </div>
            </div>
          ) : (
            <p className="py-2 text-sm text-ink-500">
              {total === 0 ? "No one has added their availability yet." : "Tap or hover over a time to see who's free."}
            </p>
          )}
        </div>
      )}

      <div className="overflow-x-auto pb-1">
        <div
          className="grid min-w-full"
          style={{ gridTemplateColumns: `3.25rem repeat(${days.length}, minmax(2.75rem, 1fr))` }}
          onPointerLeave={() => mode === "group" && setSelected(null)}
        >
          {/* Header row */}
          <div className="sticky left-0 z-10 bg-white" />
          {days.map((date, d) => (
            <button
              key={date}
              type="button"
              onClick={() => toggleDay(d)}
              className={clsx(
                "flex flex-col items-center pb-2 pt-1 leading-tight",
                mode === "mine" ? "cursor-pointer rounded-lg hover:bg-ink-50" : "cursor-default",
              )}
              title={mode === "mine" ? "Toggle whole day" : undefined}
            >
              <span className="text-[11px] font-medium uppercase tracking-wide text-ink-500">{weekdayShort(date)}</span>
              <span className="text-sm font-semibold text-ink-900">{formatMonthDay(date)}</span>
            </button>
          ))}

          {/* Body */}
          {mins.map((m, mi) => (
            <Row
              key={m}
              m={m}
              mi={mi}
              days={days}
              mode={mode}
              shown={shown}
              heat={heat}
              total={total}
              selected={selected}
              inHighlight={inHighlight}
              onDown={startDrag}
              onSelect={setSelected}
              last={mi === mins.length - 1}
            />
          ))}
        </div>
      </div>

      {mode === "group" && total > 0 && (
        <div className="mt-3 flex items-center gap-2 text-xs text-ink-500">
          <span>0/{total}</span>
          <div className="flex h-3 flex-1 max-w-48 overflow-hidden rounded-full ring-1 ring-ink-200">
            {Array.from({ length: total + 1 }, (_, i) => (
              <div key={i} className="flex-1" style={{ background: heatColor(i, total) }} />
            ))}
          </div>
          <span>
            {total}/{total} free
          </span>
        </div>
      )}
    </div>
  );
}

function heatColor(count: number, total: number) {
  if (!count || !total) return "#ffffff";
  const t = count / total;
  // emerald-500 (16,185,129) with opacity ramp; full overlap gets emerald-600.
  if (count === total) return "rgb(5 150 105)";
  return `rgba(16, 185, 129, ${0.15 + t * 0.6})`;
}

function Row({
  m,
  mi,
  days,
  mode,
  shown,
  heat,
  total,
  selected,
  inHighlight,
  onDown,
  onSelect,
  last,
}: {
  m: number;
  mi: number;
  days: string[];
  mode: "mine" | "group";
  shown: Set<string>;
  heat: Map<string, string[]>;
  total: number;
  selected: string | null;
  inHighlight: (date: string, m: number) => boolean;
  onDown: (e: React.PointerEvent, d: number, m: number) => void;
  onSelect: (k: string) => void;
  last: boolean;
}) {
  const onHour = m % 60 === 0;
  return (
    <>
      <div className="sticky left-0 z-10 bg-white pr-2 text-right">
        {onHour && <span className="relative -top-2 text-[10px] font-medium text-ink-400">{formatMin(m, { compact: true })}</span>}
      </div>
      {days.map((date, d) => {
        const k = slotKey(date, m);
        const mine = shown.has(k);
        const count = heat.get(k)?.length ?? 0;
        const hl = inHighlight(date, m);
        return (
          <div
            key={k}
            data-cell
            data-d={d}
            data-m={mi}
            onPointerDown={(e) => onDown(e, d, mi)}
            onPointerEnter={(e) => mode === "group" && e.pointerType === "mouse" && onSelect(k)}
            onClick={() => mode === "group" && onSelect(k)}
            style={mode === "group" ? { background: heatColor(count, total), touchAction: "auto" } : { touchAction: "none" }}
            className={clsx(
              "relative h-6 border-l border-ink-200",
              d === days.length - 1 && "border-r",
              onHour ? "border-t border-t-ink-200" : "border-t border-dashed border-t-ink-100",
              last && "border-b border-b-ink-200",
              mode === "mine" && (mine ? "bg-brand-400" : "bg-white hover:bg-brand-50"),
              mode === "mine" ? "cursor-pointer" : "cursor-crosshair",
              mode === "group" && selected === k && "outline outline-2 -outline-offset-2 outline-ink-900",
              hl && "after:pointer-events-none after:absolute after:inset-0 after:bg-[repeating-linear-gradient(45deg,transparent,transparent_4px,rgba(28,26,23,0.18)_4px,rgba(28,26,23,0.18)_6px)]",
            )}
          />
        );
      })}
    </>
  );
}
