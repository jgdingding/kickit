import { defaultModuleForOptionType, MEAL_META, type HangoutModule, type MealType } from "@/lib/modules";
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
 *    - fixed-time events / movie showtimes -> attendance during the slot
 *    - dated, flexible                     -> best window on that date/inside its hours
 *    - dining                              -> prioritizes standard mealtime when everyone is free,
 *                                             or nearest available time otherwise
 *    - anything else                       -> best window overall
 * 5. For combined hangouts (2+ active modules), assemble a strictly consecutive itinerary
 *    that maximizes full-span attendance and places dining at the best mealtime.
 */

export type RecOptionInput = Pick<
  OptionDTO,
  "id" | "title" | "type" | "date" | "startTime" | "endTime" | "hasGear" | "votes" | "addedByName" | "isFree" | "priceText"
> & {
  ownerName?: string | null;
  module?: HangoutModule;
  metadata?: OptionDTO["metadata"];
};

export type RecInput = {
  hangout: Pick<HangoutCore, "startDate" | "endDate" | "dayStartMin" | "dayEndMin" | "minDurationMin"> & {
    modules?: HangoutModule[];
    mealType?: MealType | null;
  };
  participants: { userId: string; name: string; availability: string[] }[];
  options: RecOptionInput[];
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
  module: HangoutModule;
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

export type PairedItineraryStep = {
  module: HangoutModule;
  optionId: string;
  suggested: { date: string; startMin: number; endMin: number };
  kind: Recommendation["kind"];
};

export type PairedItinerary = {
  date: string;
  startMin: number;
  endMin: number;
  window: TimeWindow;
  steps: PairedItineraryStep[];
  attendees: string[];
  missing: string[];
  reasons: string[];
};

export type RecOutput = {
  responded: string[];
  heat: Map<string, string[]>;
  maxHeat: number;
  bestTimes: TimeWindow[];
  optionScores: Map<string, OptionScore>;
  recommendations: Recommendation[];
  recommendationsByModule: Partial<Record<HangoutModule, Recommendation[]>>;
  pairedItinerary: PairedItinerary | null;
  unscheduled: { optionId: string; reason: string }[];
};

const VOTE_LOVE = 2;
const VOTE_OK = 1;
const VOTE_NOPE = -2;
/** Default assumed length of a fixed-time event without an end time. */
const DEFAULT_EVENT_MIN = 120;
/** Afternoon anchor for placing a suggested non-dining block inside a long window. */
const PRIME_START_MIN = 14 * 60;
/** Standard dining block length (90 minutes). */
const DINING_DURATION_MIN = 90;

const ANY_MEAL_ANCHORS = [MEAL_META.dinner, MEAL_META.lunch, MEAL_META.brunch];

type MealEval = {
  inStandard: boolean;
  distance: number;
  label: string;
};

/** Evaluates how well `startMin` fits the requested meal type (or any standard mealtime). */
export function evaluateMealStart(startMin: number, mealType: MealType | null | undefined): MealEval {
  if (mealType && mealType in MEAL_META) {
    const m = MEAL_META[mealType];
    return {
      inStandard: startMin >= m.stdStartMin && startMin <= m.stdEndMin,
      distance: Math.abs(startMin - m.idealStartMin),
      label: m.label,
    };
  }
  let best: MealEval | null = null;
  for (const m of ANY_MEAL_ANCHORS) {
    const cand: MealEval = {
      inStandard: startMin >= m.stdStartMin && startMin <= m.stdEndMin,
      distance: Math.abs(startMin - m.idealStartMin),
      label: m.label,
    };
    if (
      !best ||
      (cand.inStandard && !best.inStandard) ||
      (cand.inStandard === best.inStandard && cand.distance < best.distance)
    ) {
      best = cand;
    }
  }
  return best!;
}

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

/** Who is free for every in-grid 30-min slot of [startMin, endMin) on `date`? */
function attendeesForRange(ctx: Ctx, date: string, startMin: number, endMin: number): string[] {
  const from = Math.floor(startMin / SLOT_MIN) * SLOT_MIN;
  const slots = ctx.mins.filter((m) => m >= from && m < endMin);
  if (!slots.length) return [];
  let set = new Set(ctx.people);
  for (const m of slots) set = intersect(set, freeAt(ctx, date, m));
  return [...set];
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
      if (left && isSubset(set, left)) continue;
      for (let j = i + 1; j <= mins.length; j++) {
        const contiguous = j < mins.length && mins[j] === mins[j - 1] + SLOT_MIN;
        const next = contiguous ? intersect(set, freeAt(ctx, date, mins[j])) : new Set<string>();
        if (next.size < set.size) {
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

/** Within-window suggested block of `duration`, anchored toward `anchorMin`. */
function suggestBlock(w: TimeWindow, duration: number, anchorMin = PRIME_START_MIN) {
  const len = Math.min(duration, w.endMin - w.startMin);
  const latest = w.endMin - len;
  let start = Math.min(Math.max(anchorMin, w.startMin), latest);
  start = Math.max(w.startMin, Math.floor(start / SLOT_MIN) * SLOT_MIN);
  return { date: w.date, startMin: start, endMin: start + len };
}

/** Picks the best (window, suggested block) for a dining option, prioritizing max attendance + standard mealtime. */
function pickBestDiningSlot(
  windows: TimeWindow[],
  duration: number,
  mealType: MealType | null | undefined,
): { window: TimeWindow; suggested: { date: string; startMin: number; endMin: number }; mealEval: MealEval } | null {
  let best: {
    window: TimeWindow;
    suggested: { date: string; startMin: number; endMin: number };
    mealEval: MealEval;
  } | null = null;

  for (const w of windows) {
    const len = Math.min(duration, w.endMin - w.startMin);
    if (len < SLOT_MIN) continue;
    const latest = w.endMin - len;
    for (let s = w.startMin; s <= latest; s += SLOT_MIN) {
      const mealEval = evaluateMealStart(s, mealType);
      const cand = { window: w, suggested: { date: w.date, startMin: s, endMin: s + len }, mealEval };
      if (!best) {
        best = cand;
        continue;
      }
      // 1. Most people free
      if (cand.window.attendees.length !== best.window.attendees.length) {
        if (cand.window.attendees.length > best.window.attendees.length) best = cand;
        continue;
      }
      // 2. Inside standard mealtime window
      if (cand.mealEval.inStandard !== best.mealEval.inStandard) {
        if (cand.mealEval.inStandard) best = cand;
        continue;
      }
      // 3. Nearest to ideal meal start time
      if (cand.mealEval.distance !== best.mealEval.distance) {
        if (cand.mealEval.distance < best.mealEval.distance) best = cand;
        continue;
      }
      // 4. Earlier date, then longer window
      if (cand.window.date !== best.window.date) {
        if (cand.window.date < best.window.date) best = cand;
      } else if (cand.window.endMin - cand.window.startMin > best.window.endMin - best.window.startMin) {
        best = cand;
      }
    }
  }
  return best;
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

function stepDurationFor(mod: HangoutModule, opt: RecOptionInput | undefined): number {
  if (mod === "dining") return DINING_DURATION_MIN;
  if (mod === "movies") {
    const rt = opt?.metadata?.runtimeMin;
    return rt && rt > 0 ? Math.max(60, Math.ceil(rt / SLOT_MIN) * SLOT_MIN) : 120;
  }
  return 120;
}

function naturalOrderBonus(order: HangoutModule[], mealType: MealType | null | undefined): number {
  const iDin = order.indexOf("dining");
  const iMov = order.indexOf("movies");
  const iAct = order.indexOf("activities");
  let score = 0;
  // Breakfast / brunch naturally goes first; dinner + movie naturally eats before the movie.
  if (iDin >= 0 && (mealType === "breakfast" || mealType === "brunch")) {
    if (iDin === 0) score += 2;
  } else {
    if (iDin >= 0 && iMov >= 0 && iDin < iMov) score += 2; // Dinner -> Movie
    if (iAct >= 0 && iDin >= 0 && iAct < iDin) score += 1; // Activity -> Dinner
  }
  return score;
}

function permutations<T>(arr: T[]): T[][] {
  if (arr.length <= 1) return [arr];
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i++) {
    const rest = [...arr.slice(0, i), ...arr.slice(i + 1)];
    for (const p of permutations(rest)) out.push([arr[i], ...p]);
  }
  return out;
}

function buildPairedItinerary(
  ctx: Ctx,
  modules: HangoutModule[],
  mealType: MealType | null | undefined,
  recsByModule: Partial<Record<HangoutModule, Recommendation[]>>,
  optionById: Map<string, RecOptionInput>,
): PairedItinerary | null {
  if (modules.length < 2) return null;
  const topPerModule = modules
    .map((m) => ({ module: m, rec: recsByModule[m]?.[0] }))
    .filter((x): x is { module: HangoutModule; rec: Recommendation } => Boolean(x.rec));
  if (topPerModule.length < 2) return null;

  const anchor = topPerModule.find((x) => x.rec.kind === "fixed") ?? null;
  const N = ctx.people.length;

  // Case 1: Anchored to a fixed-time option (e.g., movie showtime or timed event).
  // Place remaining steps consecutively immediately before and/or after (15-min buffer around the fixed anchor).
  if (anchor) {
    const date = anchor.rec.suggested.date;
    const anchorStart = anchor.rec.suggested.startMin;
    const anchorEnd = anchor.rec.suggested.endMin;
    const others = topPerModule.filter((x) => x.module !== anchor.module);

    type FixedCand = {
      steps: PairedItineraryStep[];
      startMin: number;
      endMin: number;
      attendeesIds: string[];
      mealEval: MealEval | null;
      orderBonus: number;
    };
    const candidates: FixedCand[] = [];

    for (const perm of permutations(others)) {
      // Split perm into [before..., anchor, after...] for every split point k in 0..perm.length
      for (let k = 0; k <= perm.length; k++) {
        const beforeItems = perm.slice(0, k);
        const afterItems = perm.slice(k);

        const steps: PairedItineraryStep[] = [];
        let cursorBefore = anchorStart;
        const beforeBuilt: PairedItineraryStep[] = [];
        for (let i = beforeItems.length - 1; i >= 0; i--) {
          const item = beforeItems[i];
          const dur = stepDurationFor(item.module, optionById.get(item.rec.optionId));
          const gap = i === beforeItems.length - 1 ? 15 : 0;
          const endMin = cursorBefore - gap;
          const startMin = endMin - dur;
          beforeBuilt.unshift({
            module: item.module,
            optionId: item.rec.optionId,
            suggested: { date, startMin, endMin },
            kind: item.rec.kind,
          });
          cursorBefore = startMin;
        }
        steps.push(...beforeBuilt);
        steps.push({
          module: anchor.module,
          optionId: anchor.rec.optionId,
          suggested: { ...anchor.rec.suggested },
          kind: anchor.rec.kind,
        });

        let cursorAfter = anchorEnd;
        for (let i = 0; i < afterItems.length; i++) {
          const item = afterItems[i];
          const dur = stepDurationFor(item.module, optionById.get(item.rec.optionId));
          const gap = i === 0 ? 15 : 0;
          const startMin = cursorAfter + gap;
          const endMin = startMin + dur;
          steps.push({
            module: item.module,
            optionId: item.rec.optionId,
            suggested: { date, startMin, endMin },
            kind: item.rec.kind,
          });
          cursorAfter = endMin;
        }

        const spanStart = steps[0].suggested.startMin;
        const spanEnd = steps[steps.length - 1].suggested.endMin;
        if (spanStart < 0 || spanEnd > 1440 + 180) continue;

        const attendeesIds = attendeesForRange(ctx, date, spanStart, spanEnd);
        const diningStep = steps.find((s) => s.module === "dining");
        const mealEval = diningStep ? evaluateMealStart(diningStep.suggested.startMin, mealType) : null;

        candidates.push({
          steps,
          startMin: spanStart,
          endMin: spanEnd,
          attendeesIds,
          mealEval,
          orderBonus: naturalOrderBonus(
            steps.map((s) => s.module),
            mealType,
          ),
        });
      }
    }

    candidates.sort((a, b) => {
      if (b.attendeesIds.length !== a.attendeesIds.length) return b.attendeesIds.length - a.attendeesIds.length;
      if (a.mealEval && b.mealEval) {
        if (a.mealEval.inStandard !== b.mealEval.inStandard) return a.mealEval.inStandard ? -1 : 1;
        if (a.mealEval.distance !== b.mealEval.distance) return a.mealEval.distance - b.mealEval.distance;
      }
      return b.orderBonus - a.orderBonus;
    });

    const best = candidates[0];
    if (!best) return null;

    const finalIds = best.attendeesIds.length >= ctx.minAttendees ? best.attendeesIds : anchor.rec.window.attendees;
    const attendees = finalIds.map((id) => ctx.names.get(id) ?? "?");
    const missing = ctx.people.filter((id) => !finalIds.includes(id)).map((id) => ctx.names.get(id) ?? "?");

    const reasons: string[] = [
      missing.length === 0 ? (N > 1 ? "Everyone's free" : "You're free") : `${finalIds.length} of ${N} free`,
      `Anchored to ${anchor.module === "movies" ? "movie showtime" : "set event time"}`,
    ];
    if (best.mealEval) {
      reasons.push(best.mealEval.inStandard ? `${best.mealEval.label} time` : `Nearest to ${best.mealEval.label.toLowerCase()}`);
    }

    return {
      date,
      startMin: best.startMin,
      endMin: best.endMin,
      window: { date, startMin: best.startMin, endMin: best.endMin, attendees: finalIds, score: windowScore(finalIds.length, best.endMin - best.startMin) },
      steps: best.steps,
      attendees,
      missing,
      reasons,
    };
  }

  // Case 2: All active modules are flexible -> find the best strictly consecutive block across all windows!
  const stepDurs = new Map(
    topPerModule.map((x) => [x.module, stepDurationFor(x.module, optionById.get(x.rec.optionId))]),
  );
  const fullTotalDur = [...stepDurs.values()].reduce((a, b) => a + b, 0);
  const minTotalDur = topPerModule.length * 60;
  const candidateWindows = findWindows(ctx, { minSlots: Math.max(2, Math.ceil(minTotalDur / SLOT_MIN)) });
  if (!candidateWindows.length) return null;

  type FlexCand = {
    window: TimeWindow;
    steps: PairedItineraryStep[];
    startMin: number;
    endMin: number;
    mealEval: MealEval | null;
    orderBonus: number;
    fallbackDist: number;
  };
  let best: FlexCand | null = null;
  const orderings = permutations(topPerModule);

  for (const w of candidateWindows) {
    const winLen = w.endMin - w.startMin;
    // Scale durations down slightly if the window is tighter than ideal, keeping everything consecutive and 30-min aligned.
    const durs = new Map<HangoutModule, number>();
    if (winLen >= fullTotalDur) {
      for (const [m, d] of stepDurs) durs.set(m, d);
    } else {
      const share = Math.max(60, Math.floor(winLen / topPerModule.length / SLOT_MIN) * SLOT_MIN);
      for (const x of topPerModule) durs.set(x.module, Math.min(stepDurs.get(x.module)!, share));
    }
    const totalDur = [...durs.values()].reduce((a, b) => a + b, 0);
    if (totalDur > winLen) continue;

    for (const perm of orderings) {
      const orderBonus = naturalOrderBonus(
        perm.map((x) => x.module),
        mealType,
      );
      const latestStart = w.endMin - totalDur;
      for (let s = w.startMin; s <= latestStart; s += SLOT_MIN) {
        let cur = s;
        const steps: PairedItineraryStep[] = perm.map((x) => {
          const d = durs.get(x.module)!;
          const step: PairedItineraryStep = {
            module: x.module,
            optionId: x.rec.optionId,
            suggested: { date: w.date, startMin: cur, endMin: cur + d },
            kind: x.rec.kind,
          };
          cur += d;
          return step;
        });

        const diningStep = steps.find((st) => st.module === "dining");
        const mealEval = diningStep ? evaluateMealStart(diningStep.suggested.startMin, mealType) : null;
        const cand: FlexCand = {
          window: w,
          steps,
          startMin: s,
          endMin: s + totalDur,
          mealEval,
          orderBonus,
          fallbackDist: Math.abs(s - PRIME_START_MIN),
        };

        if (!best) {
          best = cand;
          continue;
        }
        // 1. Most people free for the entire consecutive block
        if (cand.window.attendees.length !== best.window.attendees.length) {
          if (cand.window.attendees.length > best.window.attendees.length) best = cand;
          continue;
        }
        // 2. Dining in standard mealtime
        if (cand.mealEval && best.mealEval) {
          if (cand.mealEval.inStandard !== best.mealEval.inStandard) {
            if (cand.mealEval.inStandard) best = cand;
            continue;
          }
          // 3. Closest to ideal mealtime
          if (cand.mealEval.distance !== best.mealEval.distance) {
            if (cand.mealEval.distance < best.mealEval.distance) best = cand;
            continue;
          }
        }
        // 4. Natural ordering (e.g., Activity -> Dinner, Brunch -> Activity, Dinner -> Movie)
        if (cand.orderBonus !== best.orderBonus) {
          if (cand.orderBonus > best.orderBonus) best = cand;
          continue;
        }
        // 5. Fallback tie-breakers: closer to prime start, then earlier date
        if (cand.fallbackDist !== best.fallbackDist) {
          if (cand.fallbackDist < best.fallbackDist) best = cand;
        } else if (cand.window.date < best.window.date) {
          best = cand;
        }
      }
    }
  }

  if (!best) return null;

  const finalIds = best.window.attendees;
  const attendees = finalIds.map((id) => ctx.names.get(id) ?? "?");
  const missing = ctx.people.filter((id) => !finalIds.includes(id)).map((id) => ctx.names.get(id) ?? "?");
  const reasons = [
    missing.length === 0 ? (N > 1 ? "Everyone's free" : "You're free") : `${finalIds.length} of ${N} free`,
  ];
  if (best.mealEval) {
    reasons.push(best.mealEval.inStandard ? `${best.mealEval.label} time` : `Nearest to ${best.mealEval.label.toLowerCase()}`);
  }
  reasons.push("Back-to-back plan");

  return {
    date: best.window.date,
    startMin: best.startMin,
    endMin: best.endMin,
    window: best.window,
    steps: best.steps,
    attendees,
    missing,
    reasons,
  };
}

export function recommend(input: RecInput): RecOutput {
  const { hangout } = input;
  const activeModules: HangoutModule[] = hangout.modules?.length ? hangout.modules : ["activities"];
  const mealType = hangout.mealType ?? null;
  const days = dateRange(hangout.startDate, hangout.endDate);
  const mins = slotMinutes(hangout.dayStartMin, hangout.dayEndMin);
  const names = new Map(input.participants.map((p) => [p.userId, p.name]));

  const valid = new Set<string>();
  for (const d of days) for (const m of mins) valid.add(slotKey(d, m));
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
    return {
      responded: [],
      heat,
      maxHeat,
      bestTimes: [],
      optionScores,
      recommendations: [],
      recommendationsByModule: {},
      pairedItinerary: null,
      unscheduled: [],
    };
  }

  const allWindows = findWindows(ctx);
  const diningDur = Math.min(hangout.minDurationMin, DINING_DURATION_MIN);
  const diningWindows = findWindows(ctx, { minSlots: Math.max(1, Math.ceil(diningDur / SLOT_MIN)) });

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
  const optionById = new Map(input.options.map((o) => [o.id, o]));

  for (const o of input.options) {
    const mod: HangoutModule = o.module ?? defaultModuleForOptionType(o.type);
    const os = optionScores.get(o.id)!;
    if (os.vetoed) {
      unscheduled.push({ optionId: o.id, reason: `Vetoed by ${os.nopes.join(", ")}` });
      continue;
    }

    let kind: Recommendation["kind"] = "flexible";
    let window: TimeWindow | undefined;
    let suggested: Recommendation["suggested"] | undefined;
    let mealEval: MealEval | null = null;

    if (o.date && (o.date < hangout.startDate || o.date > hangout.endDate)) {
      unscheduled.push({ optionId: o.id, reason: "Not during this hangout's dates" });
      continue;
    }

    const start = o.startTime ? timeToMin(o.startTime) : null;
    let end = o.endTime ? timeToMin(o.endTime) : null;
    if (start != null && end != null && end <= start) end += 1440;
    const span = start != null && end != null ? end - start : o.metadata?.runtimeMin ?? null;

    if (o.date && start != null && (span == null || span < 4 * 60)) {
      // Fixed-time event or movie showtime: who's free for (up to the first 3h of) it?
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
    } else if (mod === "dining") {
      // Dining: prioritize standard mealtime (dinner/lunch/brunch/etc.) when everyone is free,
      // falling back to the nearest available time.
      const constraintWindows = o.date
        ? findWindows(ctx, {
            date: o.date,
            fromMin: start ?? undefined,
            toMin: end ?? undefined,
            minSlots: Math.max(1, Math.ceil(diningDur / SLOT_MIN)),
          })
        : diningWindows;
      kind = o.date ? "dated" : "flexible";
      const picked = pickBestDiningSlot(constraintWindows, diningDur, mealType);
      if (!picked) {
        unscheduled.push({
          optionId: o.id,
          reason: o.date ? "Not enough people free that day" : "No time works for enough people yet",
        });
        continue;
      }
      window = picked.window;
      suggested = picked.suggested;
      mealEval = picked.mealEval;
    } else {
      const duration =
        o.metadata?.runtimeMin && mod === "movies"
          ? Math.max(SLOT_MIN, Math.ceil(o.metadata.runtimeMin / SLOT_MIN) * SLOT_MIN)
          : span != null
            ? Math.min(hangout.minDurationMin, span)
            : hangout.minDurationMin;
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
      const anchorMin = mod === "movies" ? 19 * 60 : PRIME_START_MIN;
      suggested = suggestBlock(window, duration, anchorMin);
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
    if (mealEval) {
      reasons.push(mealEval.inStandard ? `${mealEval.label} time` : `Nearest to ${mealEval.label.toLowerCase()}`);
    }
    const voteBits = [
      os.loves.length ? `${os.loves.length} love it` : null,
      os.oks.length ? `${os.oks.length} OK` : null,
      os.nopes.length ? `${os.nopes.length} nope` : null,
    ].filter(Boolean);
    if (voteBits.length) reasons.push(voteBits.join(" · "));
    const gearOwner = o.ownerName ?? o.addedByName;
    if (o.hasGear && gearOwner) reasons.push(`${gearOwner} has the gear`);
    if (o.metadata?.theater) reasons.push(o.metadata.theater);
    if (o.metadata?.cuisine) reasons.push(o.metadata.cuisine);
    if (o.isFree) reasons.push("Free");
    else if (o.priceText) reasons.push(o.priceText);
    if (kind === "fixed") reasons.push(mod === "movies" ? "Showtime" : "Set time");

    recommendations.push({
      optionId: o.id,
      module: mod,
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

  const recommendationsByModule: Partial<Record<HangoutModule, Recommendation[]>> = {};
  for (const r of recommendations) {
    const list = recommendationsByModule[r.module] ?? [];
    list.push(r);
    recommendationsByModule[r.module] = list;
  }

  const pairedItinerary = buildPairedItinerary(ctx, activeModules, mealType, recommendationsByModule, optionById);

  return {
    responded: people,
    heat,
    maxHeat,
    bestTimes,
    optionScores,
    recommendations,
    recommendationsByModule,
    pairedItinerary,
    unscheduled,
  };
}

function overlaps(a: TimeWindow, b: TimeWindow) {
  return a.date === b.date && a.startMin < b.endMin && b.startMin < a.endMin;
}
