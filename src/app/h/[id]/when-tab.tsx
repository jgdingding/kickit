"use client";

import clsx from "clsx";
import { ArrowLeft, ArrowRight, Check, Eraser, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { AvailabilityGrid } from "@/components/availability-grid";
import { Button, Card, useToast } from "@/components/ui";
import { api } from "@/lib/client";
import type { RecOutput, TimeWindow } from "@/lib/recommend";
import { dateRange, formatDate, formatMinRange, slotMinutes } from "@/lib/time";
import type { HangoutDTO } from "@/lib/types";

export function WhenTab({
  data,
  rec,
  reload,
  highlight,
  clearHighlight,
  goNext,
  goPlan,
}: {
  data: HangoutDTO;
  rec: RecOutput;
  reload: () => void;
  highlight: TimeWindow | null;
  clearHighlight: () => void;
  goNext: () => void;
  goPlan: () => void;
}) {
  const h = data.hangout;
  const toast = useToast();
  const me = data.participants.find((p) => p.userId === data.me?.id);
  const serverMine = useMemo(() => me?.availability ?? [], [me?.availability]);
  const [mine, setMine] = useState<Set<string>>(() => new Set(serverMine));
  const [mode, setMode] = useState<"mine" | "group">(highlight ? "group" : me?.respondedAt ? "group" : "mine");
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");
  const pending = useRef(0);

  // Adopt server state when it changes (e.g. edited on another device) unless a save is in flight.
  const serverSig = serverMine.join(",");
  useEffect(() => {
    if (pending.current === 0) setMine(new Set(serverSig ? serverSig.split(",") : []));
  }, [serverSig]);

  // `highlight` only changes when navigating here from the Plan tab, which remounts this tab.
  const days = useMemo(() => dateRange(h.startDate, h.endDate), [h.startDate, h.endDate]);
  const mins = useMemo(() => slotMinutes(h.dayStartMin, h.dayEndMin), [h.dayStartMin, h.dayEndMin]);
  const people = useMemo(
    () => new Map(data.participants.filter((p) => rec.responded.includes(p.userId)).map((p) => [p.userId, p.name])),
    [data.participants, rec.responded],
  );

  const save = async (next: Set<string>) => {
    setMine(next);
    setStatus("saving");
    pending.current++;
    try {
      await api("PUT", `/api/hangouts/${h.id}/availability`, { slots: [...next] });
      setStatus("saved");
      reload();
    } catch (err) {
      toast((err as Error).message, "error");
      setStatus("idle");
    } finally {
      pending.current--;
    }
  };

  const hours = (mine.size * 30) / 60;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_17rem]">
      <Card className="p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex rounded-full bg-ink-100 p-1">
            {(["mine", "group"] as const).map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={clsx(
                  "h-9 rounded-full px-4 text-sm font-medium transition",
                  mode === m ? "bg-white text-ink-900 shadow-sm" : "text-ink-500 hover:text-ink-800",
                )}
              >
                {m === "mine" ? "My availability" : `Group (${rec.responded.length})`}
              </button>
            ))}
          </div>
          {mode === "mine" ? (
            <div className="flex items-center gap-2 text-sm">
              <span className={clsx("flex items-center gap-1 text-ink-500 transition", status === "idle" && "opacity-0")}>
                {status === "saving" ? "Saving…" : (
                  <>
                    <Check className="size-4 text-emerald-600" /> Saved
                  </>
                )}
              </span>
              {mine.size > 0 && (
                <Button variant="ghost" size="sm" onClick={() => confirm("Clear all your availability?") && save(new Set())}>
                  <Eraser className="size-4" /> Clear
                </Button>
              )}
            </div>
          ) : (
            highlight && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-ink-900 py-1 pl-3 pr-1 text-xs text-white">
                  <span>
                    Showing {formatDate(highlight.date)} · {formatMinRange(highlight.startMin, highlight.endMin)}
                  </span>
                  <button
                    type="button"
                    onClick={goPlan}
                    className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 font-medium text-white transition hover:bg-white/25"
                  >
                    <ArrowLeft className="size-3" /> Back to Plan
                  </button>
                  <button onClick={clearHighlight} className="rounded-full p-1 hover:bg-white/20" aria-label="Clear highlight">
                    <X className="size-3" />
                  </button>
                </span>
              </div>
            )
          )}
        </div>

        {mode === "mine" && (
          <p className="mb-3 text-sm text-ink-500">
            <span className="font-medium text-ink-800">Press and drag</span> to paint when you&apos;re free. Tap a day
            name to fill or clear the whole day.
          </p>
        )}

        <AvailabilityGrid
          days={days}
          mins={mins}
          mode={mode}
          value={mine}
          onCommit={save}
          heat={rec.heat}
          people={people}
          highlight={mode === "group" ? highlight : null}
        />
      </Card>

      <div className="space-y-4 lg:sticky lg:top-32 lg:self-start">
        <Card className="p-5">
          <h3 className="font-semibold">You</h3>
          <p className="mt-1 text-sm text-ink-500">
            {mine.size === 0 ? "You haven't marked any free time yet." : `${hours % 1 ? hours.toFixed(1) : hours} hours marked free.`}
          </p>
          {mine.size > 0 && (
            <Button className="mt-4 w-full" onClick={goNext}>
              Next: pick activities <ArrowRight className="size-4" />
            </Button>
          )}
        </Card>
        {rec.bestTimes.length > 0 && (
          <Card className="p-5">
            <h3 className="font-semibold">Best overlap so far</h3>
            <ul className="mt-3 space-y-2">
              {rec.bestTimes.slice(0, 3).map((w) => (
                <li key={`${w.date}-${w.startMin}-${w.attendees.length}`} className="text-sm">
                  <div className="font-medium text-ink-800">{formatDate(w.date)}</div>
                  <div className="text-ink-500">
                    {formatMinRange(w.startMin, w.endMin)} · {w.attendees.length === rec.responded.length ? "everyone" : `${w.attendees.length} people`}
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        )}
        <Waiting data={data} responded={rec.responded} />
      </div>
    </div>
  );
}

function Waiting({ data, responded }: { data: HangoutDTO; responded: string[] }) {
  const waiting = data.participants.filter((p) => !responded.includes(p.userId));
  if (!waiting.length) return null;
  return (
    <Card className="p-5">
      <h3 className="font-semibold">Waiting on</h3>
      <p className="mt-1 text-sm text-ink-500">{waiting.map((w) => w.name).join(", ")}</p>
    </Card>
  );
}
