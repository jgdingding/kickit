"use client";

import { ArrowRight } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { GoogleButton } from "@/components/google-button";
import { Button, Card, Chip, Field, Input, Select, Textarea, useToast } from "@/components/ui";
import { api, useMe } from "@/lib/client";
import { addDays, daysBetween, formatDateRange, formatMin, nextWeekend, thisWeekend, todayLA } from "@/lib/time";

const TITLE_IDEAS = ["Weekend hang", "Pickleball + brunch", "Game night", "Birthday plans", "Dolores picnic", "Night out"];
const HOUR_OPTIONS = Array.from({ length: 25 }, (_, i) => i * 60);
const DURATIONS = [60, 90, 120, 180, 240, 360];

type Preset = "weekend" | "next-weekend" | "week" | "custom";

export function NewHangoutClient() {
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const { user, googleEnabled } = useMe();

  const today = todayLA();
  const presets = useMemo(
    () => ({
      weekend: thisWeekend(today),
      "next-weekend": nextWeekend(today),
      week: { start: today, end: addDays(today, 6) },
    }),
    [today],
  );

  const [title, setTitle] = useState(params.get("title") ?? "");
  const [description, setDescription] = useState("");
  const [preset, setPreset] = useState<Preset>("weekend");
  const [start, setStart] = useState(presets.weekend.start);
  const [end, setEnd] = useState(presets.weekend.end);
  const [dayStart, setDayStart] = useState(10 * 60);
  const [dayEnd, setDayEnd] = useState(23 * 60);
  const [minDuration, setMinDuration] = useState(120);
  const [hostName, setHostName] = useState("");
  const [busy, setBusy] = useState(false);

  const choose = (p: Preset) => {
    setPreset(p);
    if (p !== "custom") {
      setStart(presets[p].start);
      setEnd(presets[p].end);
    }
  };

  const rangeError =
    end < start ? "End date is before start date" : daysBetween(start, end) > 13 ? "Keep it to 14 days or less" : null;
  const hoursError = dayEnd <= dayStart ? "End time must be after start time" : null;
  const canSubmit = title.trim() && !rangeError && !hoursError && (user || hostName.trim());

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    try {
      const { id } = await api<{ id: string }>("POST", "/api/hangouts", {
        title: title.trim(),
        description: description.trim() || null,
        startDate: start,
        endDate: end,
        dayStartMin: dayStart,
        dayEndMin: dayEnd,
        minDurationMin: minDuration,
        hostName: user ? null : hostName.trim(),
      });
      router.push(`/h/${id}?created=1`);
    } catch (err) {
      toast((err as Error).message, "error");
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight">Start a hangout</h1>
      <p className="mt-1 text-ink-500">Set the when. You&apos;ll add activity ideas and invite friends next.</p>

      <form onSubmit={submit} className="mt-6 space-y-5">
        <Card className="space-y-4 p-5">
          <Field label="What's the occasion?">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Weekend hang" maxLength={80} autoFocus />
          </Field>
          <div className="flex flex-wrap gap-2">
            {TITLE_IDEAS.map((t) => (
              <Chip key={t} onClick={() => setTitle(t)} className="h-8 text-xs">
                {t}
              </Chip>
            ))}
          </div>
          <Field label="Note for friends (optional)">
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Celebrating Maya's promotion! Bring sunscreen 😎" maxLength={500} />
          </Field>
        </Card>

        <Card className="space-y-4 p-5">
          <div>
            <span className="mb-2 block text-sm font-medium text-ink-700">Which days?</span>
            <div className="flex flex-wrap gap-2">
              <Chip active={preset === "weekend"} onClick={() => choose("weekend")}>This weekend</Chip>
              <Chip active={preset === "next-weekend"} onClick={() => choose("next-weekend")}>Next weekend</Chip>
              <Chip active={preset === "week"} onClick={() => choose("week")}>Next 7 days</Chip>
              <Chip active={preset === "custom"} onClick={() => choose("custom")}>Custom</Chip>
            </div>
          </div>
          {preset === "custom" ? (
            <div className="grid grid-cols-2 gap-3">
              <Field label="From">
                <Input type="date" value={start} min={today} onChange={(e) => setStart(e.target.value)} />
              </Field>
              <Field label="To">
                <Input type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} />
              </Field>
            </div>
          ) : (
            <p className="text-sm font-medium text-ink-800">{formatDateRange(start, end)}</p>
          )}
          {rangeError && <p className="text-sm text-red-600">{rangeError}</p>}

          <div className="grid grid-cols-2 gap-3">
            <Field label="Earliest">
              <Select value={dayStart} onChange={(e) => setDayStart(Number(e.target.value))}>
                {HOUR_OPTIONS.slice(0, 24).map((m) => (
                  <option key={m} value={m}>{formatMin(m)}</option>
                ))}
              </Select>
            </Field>
            <Field label="Latest">
              <Select value={dayEnd} onChange={(e) => setDayEnd(Number(e.target.value))}>
                {HOUR_OPTIONS.slice(1).map((m) => (
                  <option key={m} value={m}>{m === 1440 ? "Midnight" : formatMin(m)}</option>
                ))}
              </Select>
            </Field>
          </div>
          {hoursError && <p className="text-sm text-red-600">{hoursError}</p>}

          <Field label="How long is the hangout?" hint="We'll only suggest windows at least this long.">
            <Select value={minDuration} onChange={(e) => setMinDuration(Number(e.target.value))}>
              {DURATIONS.map((d) => (
                <option key={d} value={d}>
                  {d < 60 ? `${d} min` : `${d / 60} hour${d === 60 ? "" : "s"}`}
                </option>
              ))}
            </Select>
          </Field>
        </Card>

        {!user && (
          <Card className="space-y-4 p-5">
            {googleEnabled && (
              <>
                <GoogleButton next="/new" className="w-full" />
                <div className="flex items-center gap-3 text-xs text-ink-400">
                  <span className="h-px flex-1 bg-ink-200" />
                  <span>or host as guest</span>
                  <span className="h-px flex-1 bg-ink-200" />
                </div>
              </>
            )}
            <Field label="Your name" hint="So your friends know who's hosting. No account needed.">
              <Input value={hostName} onChange={(e) => setHostName(e.target.value)} placeholder="Your first name" maxLength={40} />
            </Field>
          </Card>
        )}

        <Button type="submit" size="lg" loading={busy} disabled={!canSubmit} className="w-full">
          Create hangout <ArrowRight className="size-4" />
        </Button>
      </form>
    </div>
  );
}
