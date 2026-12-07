"use client";

import clsx from "clsx";
import { ArrowRight, Check, MapPin } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { GoogleButton } from "@/components/google-button";
import { Button, Card, Chip, Field, Input, Select, Textarea, useToast } from "@/components/ui";
import { api, useMe } from "@/lib/client";
import {
  ALL_MODULES,
  HANGOUT_PRESETS,
  matchPreset,
  MEAL_META,
  MEAL_TYPES,
  MODULE_META,
  type HangoutModule,
  type HangoutPreset,
  type MealType,
} from "@/lib/modules";
import { BAY_AREA_THEATERS } from "@/lib/movies-shared";
import { addDays, daysBetween, formatDateRange, formatMin, nextWeekend, thisWeekend, todayLA } from "@/lib/time";

const HOUR_OPTIONS = Array.from({ length: 25 }, (_, i) => i * 60);
const DURATIONS = [60, 90, 120, 150, 180, 240, 360];
const POPULAR_THEATER_IDS = new Set([
  "amc-metreon",
  "alamo-new-mission",
  "amc-kabuki",
  "roxie",
  "balboa",
  "stonestown",
  "grand-lake",
  "amc-bay-street",
  "daly-city-20",
  "san-mateo-12",
  "redwood-20",
]);
const POPULAR_THEATERS = BAY_AREA_THEATERS.filter((t) => POPULAR_THEATER_IDS.has(t.id));

type DatePreset = "weekend" | "next-weekend" | "week" | "custom";

export function NewHangoutClient() {
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const { user, googleEnabled } = useMe();

  const today = todayLA();
  const datePresets = useMemo(
    () => ({
      weekend: thisWeekend(today),
      "next-weekend": nextWeekend(today),
      week: { start: today, end: addDays(today, 6) },
    }),
    [today],
  );

  const [modules, setModules] = useState<HangoutModule[]>(["activities"]);
  const [preferredTheaters, setPreferredTheaters] = useState<string[]>([]);
  const [mealType, setMealType] = useState<MealType | null>(null);
  const [title, setTitle] = useState(params.get("title") ?? "");
  const [description, setDescription] = useState("");
  const [datePreset, setDatePreset] = useState<DatePreset>("weekend");
  const [start, setStart] = useState(datePresets.weekend.start);
  const [end, setEnd] = useState(datePresets.weekend.end);
  const [dayStart, setDayStart] = useState(10 * 60);
  const [dayEnd, setDayEnd] = useState(23 * 60);
  const [minDuration, setMinDuration] = useState(120);
  const [hostName, setHostName] = useState("");
  const [busy, setBusy] = useState(false);

  const activePresetKey = matchPreset(modules);
  const activePreset = HANGOUT_PRESETS.find((p) => p.key === activePresetKey) ?? HANGOUT_PRESETS[0];

  const applyPreset = (p: HangoutPreset) => {
    setModules([...p.modules]);
    setDayStart(p.defaultDayStartMin);
    setDayEnd(p.defaultDayEndMin);
    setMinDuration(p.defaultDurationMin);
    if (p.key === "dinner_movie") setMealType("dinner");
    else if (!p.modules.includes("dining")) setMealType(null);
  };

  const chooseMeal = (m: MealType | null) => {
    setMealType(m);
    if (m && modules.length === 1 && modules[0] === "dining") {
      setDayStart(MEAL_META[m].defaultDayStartMin);
      setDayEnd(MEAL_META[m].defaultDayEndMin);
    }
  };

  const toggleModule = (m: HangoutModule) => {
    setModules((prev) => {
      if (prev.includes(m)) {
        if (prev.length === 1) return prev; // Keep at least one module active.
        return prev.filter((x) => x !== m);
      }
      return ALL_MODULES.filter((x) => x === m || prev.includes(x));
    });
  };

  const toggleTheater = (name: string) => {
    setPreferredTheaters((prev) => (prev.includes(name) ? prev.filter((t) => t !== name) : [...prev, name]));
  };

  const chooseDate = (p: DatePreset) => {
    setDatePreset(p);
    if (p !== "custom") {
      setStart(datePresets[p].start);
      setEnd(datePresets[p].end);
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
        modules,
        preferredTheaters: modules.includes("movies") ? preferredTheaters : [],
        mealType: modules.includes("dining") ? mealType : null,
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
      <p className="mt-1 text-ink-500">Pick what kind of hangout you&apos;re planning, then set the when.</p>

      <form onSubmit={submit} className="mt-6 space-y-5">
        {/* Hangout type presets + composable modules */}
        <Card className="space-y-4 p-5">
          <div>
            <span className="mb-2 block text-sm font-medium text-ink-700">What kind of hangout?</span>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {HANGOUT_PRESETS.map((p) => {
                const selected = activePresetKey === p.key;
                return (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => applyPreset(p)}
                    className={clsx(
                      "flex flex-col items-start rounded-2xl p-3 text-left ring-1 transition active:scale-[0.98]",
                      selected
                        ? "bg-brand-50/70 ring-2 ring-brand-500"
                        : "bg-white ring-ink-200 hover:bg-ink-50 hover:ring-ink-300",
                    )}
                  >
                    <span className="text-xl leading-none">{p.emoji}</span>
                    <span className="mt-2 text-sm font-semibold text-ink-900">{p.label}</span>
                    <span className="mt-0.5 text-[11px] leading-snug text-ink-500">{p.tagline}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-ink-100 pt-3">
            <span className="mb-2 block text-xs font-medium text-ink-500">
              Or mix &amp; match sections (you can also add/remove later):
            </span>
            <div className="flex flex-wrap gap-2">
              {ALL_MODULES.map((m) => {
                const meta = MODULE_META[m];
                const on = modules.includes(m);
                return (
                  <Chip key={m} active={on} onClick={() => toggleModule(m)} className="h-8 text-xs">
                    {on && <Check className="size-3.5" />}
                    <span>{meta.emoji}</span>
                    {meta.label}
                  </Chip>
                );
              })}
            </div>
          </div>

          {modules.includes("dining") && (
            <div className="rounded-xl bg-ink-50 p-3.5 ring-1 ring-ink-200/70">
              <div className="text-xs font-semibold text-ink-700">
                🍽️ Which meal? <span className="font-normal text-ink-500">(we&apos;ll prioritize standard meal times)</span>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Chip active={mealType === null} onClick={() => chooseMeal(null)} className="h-7 px-2.5 text-xs">
                  Any meal
                </Chip>
                {MEAL_TYPES.map((m) => (
                  <Chip
                    key={m.key}
                    active={mealType === m.key}
                    onClick={() => chooseMeal(m.key)}
                    className="h-7 px-2.5 text-xs"
                  >
                    <span>{m.emoji}</span> {m.label}
                  </Chip>
                ))}
              </div>
            </div>
          )}

          {modules.includes("movies") && (
            <div className="rounded-xl bg-ink-50 p-3.5 ring-1 ring-ink-200/70">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-700">
                <MapPin className="size-3.5 text-brand-600" />
                Preferred Bay Area theaters (optional — everyone can edit later)
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {POPULAR_THEATERS.map((t) => (
                  <Chip
                    key={t.id}
                    active={preferredTheaters.includes(t.name)}
                    onClick={() => toggleTheater(t.name)}
                    className="h-7 px-2.5 text-xs"
                  >
                    {t.name}
                  </Chip>
                ))}
              </div>
            </div>
          )}
        </Card>

        <Card className="space-y-4 p-5">
          <Field label="What's the occasion?">
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={activePreset.titleIdeas[0]}
              maxLength={80}
              autoFocus
            />
          </Field>
          <div className="flex flex-wrap gap-2">
            {activePreset.titleIdeas.map((t) => (
              <Chip key={t} onClick={() => setTitle(t)} className="h-8 text-xs">
                {t}
              </Chip>
            ))}
          </div>
          <Field label="Note for friends (optional)">
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Celebrating Maya's promotion! Bring sunscreen 😎"
              maxLength={500}
            />
          </Field>
        </Card>

        <Card className="space-y-4 p-5">
          <div>
            <span className="mb-2 block text-sm font-medium text-ink-700">Which days?</span>
            <div className="flex flex-wrap gap-2">
              <Chip active={datePreset === "weekend"} onClick={() => chooseDate("weekend")}>This weekend</Chip>
              <Chip active={datePreset === "next-weekend"} onClick={() => chooseDate("next-weekend")}>Next weekend</Chip>
              <Chip active={datePreset === "week"} onClick={() => chooseDate("week")}>Next 7 days</Chip>
              <Chip active={datePreset === "custom"} onClick={() => chooseDate("custom")}>Custom</Chip>
            </div>
          </div>
          {datePreset === "custom" ? (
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
                  {d % 60 ? `${d / 60} hours` : `${d / 60} hour${d === 60 ? "" : "s"}`}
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
