import { describe, expect, it } from "vitest";
import { recommend, type RecInput } from "@/lib/recommend";
import { slotKey } from "@/lib/time";

const SAT = "2026-12-05";
const SUN = "2026-12-06";

/** Build availability for [fromHour, toHour) on a date. */
function hours(date: string, from: number, to: number): string[] {
  const out: string[] = [];
  for (let m = from * 60; m < to * 60; m += 30) out.push(slotKey(date, m));
  return out;
}

const base: RecInput["hangout"] = {
  startDate: SAT,
  endDate: SUN,
  dayStartMin: 9 * 60,
  dayEndMin: 23 * 60,
  minDurationMin: 120,
};

describe("recommend", () => {
  it("returns nothing until someone responds", () => {
    const out = recommend({
      hangout: base,
      participants: [{ userId: "a", name: "A", availability: [] }],
      options: [],
    });
    expect(out.bestTimes).toEqual([]);
    expect(out.recommendations).toEqual([]);
  });

  it("finds the window where everyone overlaps", () => {
    const out = recommend({
      hangout: base,
      participants: [
        { userId: "a", name: "Ann", availability: hours(SAT, 10, 18) },
        { userId: "b", name: "Ben", availability: hours(SAT, 13, 20) },
        { userId: "c", name: "Cat", availability: [...hours(SAT, 12, 16), ...hours(SUN, 10, 12)] },
      ],
      options: [],
    });
    const top = out.bestTimes[0];
    expect(top.date).toBe(SAT);
    expect(top.startMin).toBe(13 * 60);
    expect(top.endMin).toBe(16 * 60);
    expect(top.attendees.sort()).toEqual(["a", "b", "c"]);
    expect(out.maxHeat).toBe(3);
  });

  it("produces only maximal windows (no duplicates contained in others)", () => {
    const out = recommend({
      hangout: base,
      participants: [
        { userId: "a", name: "Ann", availability: hours(SAT, 10, 18) },
        { userId: "b", name: "Ben", availability: hours(SAT, 10, 18) },
      ],
      options: [{ id: "o1", title: "Hike", type: "custom", date: null, startTime: null, endTime: null, hasGear: false, votes: [], addedByName: null, isFree: null, priceText: null }],
    });
    expect(out.bestTimes).toHaveLength(1);
    expect(out.bestTimes[0]).toMatchObject({ startMin: 600, endMin: 1080 });
    // Suggested block anchors to early afternoon inside a long window.
    expect(out.recommendations[0].suggested).toEqual({ date: SAT, startMin: 14 * 60, endMin: 16 * 60 });
  });

  it("ranks loved, well-attended activities first and vetoes majority-nope", () => {
    const participants = [
      { userId: "a", name: "Ann", availability: hours(SAT, 10, 22) },
      { userId: "b", name: "Ben", availability: hours(SAT, 10, 22) },
      { userId: "c", name: "Cat", availability: hours(SAT, 10, 22) },
    ];
    const opt = (id: string, votes: { userId: string; value: number }[], extra = {}) => ({
      id,
      title: id,
      type: "custom" as const,
      date: null,
      startTime: null,
      endTime: null,
      hasGear: false,
      votes,
      addedByName: null,
      isFree: null,
      priceText: null,
      ...extra,
    });
    const out = recommend({
      hangout: base,
      participants,
      options: [
        opt("meh", [{ userId: "a", value: 1 }]),
        opt("loved", [
          { userId: "a", value: 2 },
          { userId: "b", value: 2 },
          { userId: "c", value: 1 },
        ]),
        opt("hated", [
          { userId: "a", value: 2 },
          { userId: "b", value: -2 },
          { userId: "c", value: -2 },
        ]),
      ],
    });
    expect(out.recommendations.map((r) => r.optionId)).toEqual(["loved", "meh"]);
    expect(out.unscheduled.find((u) => u.optionId === "hated")?.reason).toMatch(/Vetoed/);
    expect(out.recommendations[0].reasons).toContain("Everyone's free");
  });

  it("schedules fixed-time events at their time and counts who can make it", () => {
    const out = recommend({
      hangout: base,
      participants: [
        { userId: "a", name: "Ann", availability: hours(SAT, 18, 23) },
        { userId: "b", name: "Ben", availability: hours(SAT, 10, 17) },
        { userId: "c", name: "Cat", availability: hours(SAT, 19, 23) },
      ],
      options: [
        {
          id: "show",
          title: "Concert",
          type: "event",
          date: SAT,
          startTime: "20:00",
          endTime: "22:00",
          hasGear: false,
          votes: [{ userId: "a", value: 2 }],
          addedByName: "Ann",
          isFree: false,
          priceText: "$25",
        },
        {
          id: "sunday-thing",
          title: "Next week",
          type: "event",
          date: "2026-12-12",
          startTime: "12:00",
          endTime: null,
          hasGear: false,
          votes: [],
          addedByName: null,
          isFree: null,
          priceText: null,
        },
      ],
    });
    const rec = out.recommendations.find((r) => r.optionId === "show")!;
    expect(rec.kind).toBe("fixed");
    expect(rec.suggested).toEqual({ date: SAT, startMin: 1200, endMin: 1320 });
    expect(rec.attendees.sort()).toEqual(["Ann", "Cat"]);
    expect(rec.missing).toEqual(["Ben"]);
    expect(out.unscheduled.find((u) => u.optionId === "sunday-thing")?.reason).toMatch(/dates/);
  });

  it("keeps all-day dated events within their date and hours", () => {
    const out = recommend({
      hangout: base,
      participants: [
        { userId: "a", name: "Ann", availability: [...hours(SAT, 10, 12), ...hours(SUN, 11, 17)] },
        { userId: "b", name: "Ben", availability: [...hours(SAT, 10, 12), ...hours(SUN, 12, 18)] },
      ],
      options: [
        {
          id: "fair",
          title: "Street fair",
          type: "event",
          date: SUN,
          startTime: "10:00",
          endTime: "18:00",
          hasGear: false,
          votes: [],
          addedByName: null,
          isFree: true,
          priceText: null,
        },
      ],
    });
    const rec = out.recommendations[0];
    expect(rec.kind).toBe("dated");
    expect(rec.window).toMatchObject({ date: SUN, startMin: 12 * 60, endMin: 17 * 60 });
    expect(rec.reasons).toContain("Free");
  });

  it("builds a paired Dinner + Movie itinerary anchored before an evening showtime", () => {
    const out = recommend({
      hangout: { ...base, modules: ["dining", "movies"] },
      participants: [
        { userId: "a", name: "Ann", availability: hours(SAT, 17, 23) },
        { userId: "b", name: "Ben", availability: hours(SAT, 17, 23) },
      ],
      options: [
        {
          id: "nopa",
          title: "Nopa",
          type: "restaurant",
          module: "dining",
          date: null,
          startTime: null,
          endTime: null,
          hasGear: false,
          votes: [
            { userId: "a", value: 2 },
            { userId: "b", value: 2 },
          ],
          addedByName: "Ann",
          isFree: false,
          priceText: "$$$",
          metadata: { cuisine: "Californian" },
        },
        {
          id: "dune",
          title: "Dune: Part Two (IMAX)",
          type: "movie",
          module: "movies",
          date: SAT,
          startTime: "19:30",
          endTime: "22:00",
          hasGear: false,
          votes: [
            { userId: "a", value: 2 },
            { userId: "b", value: 1 },
          ],
          addedByName: "Ben",
          isFree: false,
          priceText: null,
          metadata: { theater: "AMC Metreon 16", runtimeMin: 150 },
        },
      ],
    });

    expect(out.recommendationsByModule.dining?.[0].optionId).toBe("nopa");
    expect(out.recommendationsByModule.movies?.[0].optionId).toBe("dune");
    expect(out.pairedItinerary).not.toBeNull();
    expect(out.pairedItinerary!.steps.map((s) => s.optionId)).toEqual(["nopa", "dune"]);
    expect(out.pairedItinerary!.steps[0].suggested.endMin).toBe(19 * 60 + 15);
    expect(out.pairedItinerary!.steps[1].suggested.startMin).toBe(19 * 60 + 30);
    expect(out.pairedItinerary!.attendees.sort()).toEqual(["Ann", "Ben"]);
  });

  it("prioritizes standard meal times when everyone is free, and falls back to nearest available time", () => {
    const rest = {
      id: "r1",
      title: "Nopa",
      type: "restaurant" as const,
      module: "dining" as const,
      date: null,
      startTime: null,
      endTime: null,
      hasGear: false,
      votes: [{ userId: "a", value: 2 }],
      addedByName: "Ann",
      isFree: false,
      priceText: "$$$",
    };

    // Everyone is free for a long morning block (9-14) AND a shorter dinner block (17-20):
    // Dinner should pick 18:30-20:00 (not the longer morning block).
    const dinner = recommend({
      hangout: { ...base, modules: ["dining"], mealType: "dinner" },
      participants: [
        { userId: "a", name: "Ann", availability: [...hours(SAT, 9, 14), ...hours(SAT, 17, 20)] },
        { userId: "b", name: "Ben", availability: [...hours(SAT, 9, 14), ...hours(SAT, 17, 20)] },
      ],
      options: [rest],
    });
    expect(dinner.recommendations[0].suggested).toEqual({ date: SAT, startMin: 18 * 60 + 30, endMin: 20 * 60 });
    expect(dinner.recommendations[0].reasons).toContain("Dinner time");

    // Brunch should pick 11:00-12:30 inside the same availability!
    const brunch = recommend({
      hangout: { ...base, modules: ["dining"], mealType: "brunch" },
      participants: [
        { userId: "a", name: "Ann", availability: [...hours(SAT, 9, 14), ...hours(SAT, 17, 20)] },
        { userId: "b", name: "Ben", availability: [...hours(SAT, 9, 14), ...hours(SAT, 17, 20)] },
      ],
      options: [rest],
    });
    expect(brunch.recommendations[0].suggested).toEqual({ date: SAT, startMin: 11 * 60, endMin: 12 * 60 + 30 });
    expect(brunch.recommendations[0].reasons).toContain("Brunch time");

    // If standard dinner (5:30-7:30 PM) isn't available (only 8:00-10:30 PM), fall back to nearest available (8:00 PM).
    const lateOnly = recommend({
      hangout: { ...base, modules: ["dining"], mealType: "dinner" },
      participants: [
        { userId: "a", name: "Ann", availability: hours(SAT, 20, 23) },
        { userId: "b", name: "Ben", availability: hours(SAT, 20, 23) },
      ],
      options: [rest],
    });
    expect(lateOnly.recommendations[0].suggested).toEqual({ date: SAT, startMin: 20 * 60, endMin: 21 * 60 + 30 });
    expect(lateOnly.recommendations[0].reasons).toContain("Nearest to dinner");
  });

  it("keeps combined hangouts strictly consecutive and avoids pushing dinner to 8 PM", () => {
    const act = {
      id: "act1",
      title: "Board games",
      type: "custom" as const,
      module: "activities" as const,
      date: null,
      startTime: null,
      endTime: null,
      hasGear: false,
      votes: [{ userId: "a", value: 2 }],
      addedByName: "Ann",
      isFree: true,
      priceText: null,
    };
    const din = {
      id: "din1",
      title: "San Ho Won",
      type: "restaurant" as const,
      module: "dining" as const,
      date: null,
      startTime: null,
      endTime: null,
      hasGear: false,
      votes: [{ userId: "a", value: 2 }],
      addedByName: "Ann",
      isFree: false,
      priceText: "$$$",
    };

    // Everyone free 6 PM - 10 PM with Dinner + Activity:
    // Should put Dinner first right at ideal 6:30-8:00 PM -> Activity 8:00-10:00 PM (consecutive, NOT dinner at 8 PM!).
    const evening = recommend({
      hangout: { ...base, modules: ["activities", "dining"], mealType: "dinner" },
      participants: [
        { userId: "a", name: "Ann", availability: hours(SAT, 18, 22) },
        { userId: "b", name: "Ben", availability: hours(SAT, 18, 22) },
      ],
      options: [act, din],
    });
    const steps1 = evening.pairedItinerary!.steps;
    expect(steps1.map((s) => s.optionId)).toEqual(["din1", "act1"]);
    expect(steps1[0].suggested).toEqual({ date: SAT, startMin: 18 * 60 + 30, endMin: 20 * 60 });
    expect(steps1[1].suggested).toEqual({ date: SAT, startMin: 20 * 60, endMin: 22 * 60 });
    expect(steps1[0].suggested.endMin).toBe(steps1[1].suggested.startMin); // strictly consecutive

    // Everyone free 2 PM - 10 PM with Dinner + Activity:
    // Should put Activity 4:30-6:30 PM -> Dinner 6:30-8:00 PM (consecutive, dinner right at 6:30 PM!).
    const allAfternoon = recommend({
      hangout: { ...base, modules: ["activities", "dining"], mealType: "dinner" },
      participants: [
        { userId: "a", name: "Ann", availability: hours(SAT, 14, 22) },
        { userId: "b", name: "Ben", availability: hours(SAT, 14, 22) },
      ],
      options: [act, din],
    });
    const steps2 = allAfternoon.pairedItinerary!.steps;
    expect(steps2.map((s) => s.optionId)).toEqual(["act1", "din1"]);
    expect(steps2[1].suggested).toEqual({ date: SAT, startMin: 18 * 60 + 30, endMin: 20 * 60 });
    expect(steps2[0].suggested.endMin).toBe(steps2[1].suggested.startMin); // strictly consecutive
  });

  it("places Lunch before a matinee movie and Dinner after a matinee movie (both consecutive)", () => {
    const matinee = {
      id: "mov1",
      title: "Matinee Movie",
      type: "movie" as const,
      module: "movies" as const,
      date: SAT,
      startTime: "14:00",
      endTime: "16:00",
      hasGear: false,
      votes: [{ userId: "a", value: 2 }],
      addedByName: "Ann",
      isFree: false,
      priceText: null,
    };
    const rest = {
      id: "din1",
      title: "Tartine",
      type: "restaurant" as const,
      module: "dining" as const,
      date: null,
      startTime: null,
      endTime: null,
      hasGear: false,
      votes: [{ userId: "a", value: 2 }],
      addedByName: "Ann",
      isFree: false,
      priceText: "$$",
    };

    const withLunch = recommend({
      hangout: { ...base, modules: ["dining", "movies"], mealType: "lunch" },
      participants: [
        { userId: "a", name: "Ann", availability: hours(SAT, 11, 20) },
        { userId: "b", name: "Ben", availability: hours(SAT, 11, 20) },
      ],
      options: [matinee, rest],
    });
    expect(withLunch.pairedItinerary!.steps.map((s) => s.optionId)).toEqual(["din1", "mov1"]);
    expect(withLunch.pairedItinerary!.steps[0].suggested.startMin).toBe(12 * 60 + 15);

    const withDinner = recommend({
      hangout: { ...base, modules: ["dining", "movies"], mealType: "dinner" },
      participants: [
        { userId: "a", name: "Ann", availability: hours(SAT, 11, 20) },
        { userId: "b", name: "Ben", availability: hours(SAT, 11, 20) },
      ],
      options: [matinee, rest],
    });
    expect(withDinner.pairedItinerary!.steps.map((s) => s.optionId)).toEqual(["mov1", "din1"]);
    expect(withDinner.pairedItinerary!.steps[1].suggested.startMin).toBe(16 * 60 + 15);
  });
});
