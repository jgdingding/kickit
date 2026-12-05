import { dateRange, SLOT_MIN, slotKey, slotMinutes, timeToMin } from "@/lib/time";
import type { HangoutCore, OptionDTO } from "@/lib/types";

/**
 * Recommendation engine (pure; runs on the client so votes/availability feel instant).
 *
 * 1. Heatmap: who is free in each 30-min slot.
 * 2. Windows: maximal runs of slots where the same set of people is free for at
 *    least the minimum duration. Score = attendees² × 10 + hours (capped).
 * 3. Option score from votes: love +2, ok +1, nope −2, +0.5 if someone has the gear.
 *    Majority-nope options are vetoed.
 * 4. Pair each option with its best feasible time:
 *    - fixed-time events  -> attendance during the event
 *    - dated, flexible    -> best window on that date/inside its hours
 *    - anything else      -> best window overall
 */

export type RecInput = {
  hangout: Pick<HangoutCore, "startDate" | "endDate" | "dayStartMin" | "dayEndMin" | "minDurationMin">;
  participants: { userId: string; name: string; availability: string[] }[];
  options: (Pick<
    OptionDTO,
    "id" | "title" | "type" | "date" | "startTime" | "endTime" | "hasGear" | "votes" | "addedByName" | "isFree" | "priceText"
  > & { ownerName?: string | null })[];
};

export type TimeWindow = {
  date: string;
  startMin: number;
  endMin: number;
  attendees: string[];
  score: number;
};

export type OptionScore = {
  optionId: string;
  raw: number;
  loves: string[];
  oks: string[];
  nopes: string[];
  vetoed: boolean;
};

export type Recommendation = {
  optionId: string;
  kind: "fixed" | "dated" | "flexible";
  /** The free window this fits in. */
  window: TimeWindow;
  /** A concrete suggested time inside the window. */
  suggested: { date: string; startMin: number; endMin: number };
  attendees: string[];
  missing: string[];
  score: number;
  reasons: string[];
};

export type RecOutput = {
  responded: string[];
  heat: Map<string, string[]>;
  maxHeat: number;
  bestTimes: TimeWindow[];
  optionScores: Map<string, OptionScore>;
  recommendations: Recommendation[];
  unscheduled: { optionId: string; reason: string }[];
};

const VOTE_LOVE = 2;
const VOTE_OK = 1;
const VOTE_NOPE = -2;
/** Default assumed length of a fixed-time event without an end time. */
const DEFAULT_EVENT_MIN = 120;
/** Afternoon anchor for placing a suggested block inside a long window. */
const PRIME_START_MIN = 14 * 60;

type Ctx = {
  days: string[];
  mins: number[];
  avail: Map<string, Set<string>>; // slotKey -> userIds
  people: string[]; // responded userIds
  names: Map<string, string>;
  minSlots: number;
  minAttendees: number;
};

function freeAt(ctx: Ctx, date: string, min: number): Set<string> {
  return ctx.avail.get(slotKey(date, min)) ?? new Set();
}

function intersect(a: Set<string>, b: Set<string>): Set<string> {
  const out = new Set<string>();
  for (const x of a) if (b.has(x)) out.add(x);
  return out;
}

function isSubset(a: Set<string>, b: Set<string>) {
  for (const x of a) if (!b.has(x)) return false;
  return true;
}

function windowScore(attendees: number, minutes: number) {
  return attendees * attendees * 10 + Math.min(minutes / 60, 6);
}

/** Maximal windows (per attendee set) within an optional date / time constraint. */
function findWindows(
  ctx: Ctx,
  constraint: { date?: string | null; fromMin?: number; toMin?: number; minSlots?: number } = {},
): TimeWindow[] {
  const out: TimeWindow[] = [];
  const minSlots = constraint.minSlots ?? ctx.minSlots;
  const days = constraint.date ? ctx.days.filter((d) => d === constraint.date) : ctx.days;
  const mins = ctx.mins.filter(
    (m) => (constraint.fromMin == null || m >= constraint.fromMin) && (constraint.toMin == null || m + SLOT_MIN <= constraint.toMin),
  );

  for (const date of days) {
    for (let i = 0; i < mins.length; i++) {
      const left = i > 0 && mins[i - 1] === mins[i] - SLOT_MIN ? freeAt(ctx, date, mins[i - 1]) : null;
      let set = freeAt(ctx, date, mins[i]);
      if (set.size < ctx.minAttendees) continue;
      // If everyone free here was also free in the previous slot, every window starting
      // here extends left, so it is found from an earlier start instead.
      if (left && isSubset(set, left)) continue;
      for (let j = i + 1; j <= mins.length; j++) {
        const contiguous = j < mins.length && mins[j] === mins[j - 1] + SLOT_MIN;
        const next = contiguous ? intersect(set, freeAt(ctx, date, mins[j])) : new Set<string>();
        if (next.size < set.size) {
          // [i, j) can't extend right for `set`; record it if it can't extend left either.
          const leftMaximal = !left || !isSubset(set, left);
          if (leftMaximal && j - i >= minSlots && set.size >= ctx.minAttendees) {
            const startMin = mins[i];
            const endMin = mins[j - 1] + SLOT_MIN;
            out.push({ date, startMin, endMin, attendees: [...set], score: windowScore(set.size, endMin - startMin) });
          }
          if (next.size < ctx.minAttendees) break;
          set = next;
        }
      }
    }
  }
  return out.sort((a, b) => b.score - a.score || a.date.localeCompare(b.date) || a.startMin - b.startMin);
}

/** Within-window suggested block of `duration`, anchored toward early afternoon. */
function suggestBlock(w: TimeWindow, duration: number) {
  const len = Math.min(duration, w.endMin - w.startMin);
  const latest = w.endMin - len;
  let start = Math.min(Math.max(PRIME_START_MIN, w.startMin), latest);
  start = Math.max(w.startMin, Math.floor(start / SLOT_MIN) * SLOT_MIN);
  return { date: w.date, startMin: start, endMin: start + len };
}

export function scoreOptions(input: RecInput): Map<string, OptionScore> {
  const names = new Map(input.participants.map((p) => [p.userId, p.name]));
  const out = new Map<string, OptionScore>();
  for (const o of input.options) {
    const loves: string[] = [];
    const oks: string[] = [];
    const nopes: string[] = [];
    for (const v of o.votes) {
      const n = names.get(v.userId);
      if (!n) continue;
      if (v.value === VOTE_LOVE) loves.push(n);
      else if (v.value === VOTE_OK) oks.push(n);
      else if (v.value === VOTE_NOPE) nopes.push(n);
    }
    const raw = 2 * loves.length + oks.length - 2 * nopes.length + (o.hasGear ? 0.5 : 0);
    const voters = loves.length + oks.length + nopes.length;
    out.set(o.id, { optionId: o.id, raw, loves, oks, nopes, vetoed: nopes.length > 0 && nopes.length * 2 > voters });
  }
  return out;
}

export function recommend(input: RecInput): RecOutput {
  const { hangout } = input;
  const days = dateRange(hangout.startDate, hangout.endDate);
  const mins = slotMinutes(hangout.dayStartMin, hangout.dayEndMin);
  const names = new Map(input.participants.map((p) => [p.userId, p.name]));

  const valid = new Set<string>();
  for (const d of days) for (const m of mins) valid.add(slotKey(d, m));
  // Ignore stale slots outside the grid (e.g. after the host changes dates/hours).
  const respondedPeople = input.participants.filter((p) => p.availability.some((k) => valid.has(k)));
  const people = respondedPeople.map((p) => p.userId);
  const avail = new Map<string, Set<string>>();
  for (const p of respondedPeople) {
    for (const key of p.availability) {
      if (!valid.has(key)) continue;
      let s = avail.get(key);
      if (!s) avail.set(key, (s = new Set()));
      s.add(p.userId);
    }
  }
  const heat = new Map<string, string[]>();
  let maxHeat = 0;
  for (const [k, s] of avail) {
    heat.set(k, [...s]);
    maxHeat = Math.max(maxHeat, s.size);
  }

  const N = people.length;
  const ctx: Ctx = {
    days,
    mins,
    avail,
    people,
    names,
    minSlots: Math.max(1, Math.ceil(hangout.minDurationMin / SLOT_MIN)),
    minAttendees: N >= 2 ? Math.max(2, Math.ceil(N / 2)) : 1,
  };

  const optionScores = scoreOptions(input);
  if (N === 0) {
    return { responded: [], heat, maxHeat, bestTimes: [], optionScores, recommendations: [], unscheduled: [] };
  }

  const allWindows = findWindows(ctx);
  // Best times: top windows, at most 2 per day, skipping near-duplicates.
  const bestTimes: TimeWindow[] = [];
  const perDay = new Map<string, number>();
  for (const w of allWindows) {
    if ((perDay.get(w.date) ?? 0) >= 2) continue;
    if (bestTimes.some((b) => b.date === w.date && b.attendees.length === w.attendees.length && overlaps(b, w))) continue;
    bestTimes.push(w);
    perDay.set(w.date, (perDay.get(w.date) ?? 0) + 1);
    if (bestTimes.length >= 6) break;
  }

  const recommendations: Recommendation[] = [];
  const unscheduled: { optionId: string; reason: string }[] = [];

  for (const o of input.options) {
    const os = optionScores.get(o.id)!;
    if (os.vetoed) {
      unscheduled.push({ optionId: o.id, reason: `Vetoed by ${os.nopes.join(", ")}` });
      continue;
    }

    let kind: Recommendation["kind"] = "flexible";
    let window: TimeWindow | undefined;
    let suggested: Recommendation["suggested"] | undefined;

    if (o.date && (o.date < hangout.startDate || o.date > hangout.endDate)) {
      unscheduled.push({ optionId: o.id, reason: "Not during this hangout's dates" });
      continue;
    }

    const start = o.startTime ? timeToMin(o.startTime) : null;
    let end = o.endTime ? timeToMin(o.endTime) : null;
    if (start != null && end != null && end <= start) end += 1440;
    const span = start != null && end != null ? end - start : null;

    if (o.date && start != null && (span == null || span < 4 * 60)) {
      // Fixed-time event: who's free for (the first 3h of) it?
      kind = "fixed";
      const dur = span ?? DEFAULT_EVENT_MIN;
      const checkUntil = start + Math.min(dur, 180);
      const from = Math.floor(start / SLOT_MIN) * SLOT_MIN;
      const slots = mins.filter((m) => m >= from && m < checkUntil);
      if (!slots.length) {
        unscheduled.push({ optionId: o.id, reason: "Happens outside the hours you picked" });
        continue;
      }
      let set = new Set(people);
      for (const m of slots) set = intersect(set, freeAt(ctx, o.date, m));
      const endMin = start + dur;
      window = { date: o.date, startMin: start, endMin, attendees: [...set], score: windowScore(set.size, dur) };
      suggested = { date: o.date, startMin: start, endMin };
    } else {
      const duration = span != null ? Math.min(hangout.minDurationMin, span) : hangout.minDurationMin;
      const constraint = o.date
        ? { date: o.date, fromMin: start ?? undefined, toMin: end ?? undefined, minSlots: Math.max(1, Math.ceil(duration / SLOT_MIN)) }
        : {};
      kind = o.date ? "dated" : "flexible";
      window = (o.date ? findWindows(ctx, constraint) : allWindows)[0];
      if (!window) {
        unscheduled.push({
          optionId: o.id,
          reason: o.date ? "Not enough people free that day" : "No time works for enough people yet",
        });
        continue;
      }
      suggested = suggestBlock(window, duration);
    }

    const attendees = window.attendees;
    if (attendees.length < ctx.minAttendees) {
      unscheduled.push({ optionId: o.id, reason: attendees.length ? `Only ${attendees.length} of ${N} free then` : "Nobody's free then" });
      continue;
    }

    const attendance = attendees.length / N;
    const pref = Math.max(0.25, os.raw + 1);
    const score = pref * attendance * attendance * 10 + Math.min((window.endMin - window.startMin) / 60, 4) * 0.1;
    const missing = people.filter((p) => !attendees.includes(p)).map((p) => names.get(p) ?? "?");

    const reasons: string[] = [];
    reasons.push(missing.length === 0 ? (N > 1 ? "Everyone's free" : "You're free") : `${attendees.length} of ${N} free`);
    const voteBits = [
      os.loves.length ? `${os.loves.length} love it` : null,
      os.oks.length ? `${os.oks.length} OK` : null,
      os.nopes.length ? `${os.nopes.length} nope` : null,
    ].filter(Boolean);
    if (voteBits.length) reasons.push(voteBits.join(" · "));
    const gearOwner = o.ownerName ?? o.addedByName;
    if (o.hasGear && gearOwner) reasons.push(`${gearOwner} has the gear`);
    if (o.isFree) reasons.push("Free");
    else if (o.priceText) reasons.push(o.priceText);
    if (kind === "fixed") reasons.push("Set time");

    recommendations.push({
      optionId: o.id,
      kind,
      window,
      suggested: suggested!,
      attendees: attendees.map((a) => names.get(a) ?? "?"),
      missing,
      score,
      reasons,
    });
  }

  recommendations.sort((a, b) => b.score - a.score);
  return { responded: people, heat, maxHeat, bestTimes, optionScores, recommendations, unscheduled };
}

function overlaps(a: TimeWindow, b: TimeWindow) {
  return a.date === b.date && a.startMin < b.endMin && b.startMin < a.endMin;
}
