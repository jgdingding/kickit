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
});
