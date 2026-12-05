import { describe, expect, it } from "vitest";
import {
  addDays,
  dateRange,
  formatMin,
  isoToLocal,
  localToDate,
  nextWeekend,
  thisWeekend,
} from "@/lib/time";
import { buildICS, googleCalendarUrl } from "@/lib/calendar";

describe("time", () => {
  it("adds days across months", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(dateRange("2026-12-04", "2026-12-06")).toEqual(["2026-12-04", "2026-12-05", "2026-12-06"]);
  });

  it("computes weekends", () => {
    // 2026-12-02 is a Wednesday
    expect(thisWeekend("2026-12-02")).toEqual({ start: "2026-12-04", end: "2026-12-06" });
    expect(thisWeekend("2026-12-05")).toEqual({ start: "2026-12-05", end: "2026-12-06" });
    expect(nextWeekend("2026-12-04")).toEqual({ start: "2026-12-11", end: "2026-12-13" });
    expect(nextWeekend("2026-12-02")).toEqual({ start: "2026-12-04", end: "2026-12-06" });
  });

  it("formats minutes", () => {
    expect(formatMin(540)).toBe("9 AM");
    expect(formatMin(570)).toBe("9:30 AM");
    expect(formatMin(720)).toBe("12 PM");
    expect(formatMin(0)).toBe("12 AM");
    expect(formatMin(1260, { compact: true })).toBe("9p");
  });

  it("converts ISO to LA local", () => {
    expect(isoToLocal("2026-12-05T09:30:00-08:00")).toEqual({ date: "2026-12-05", time: "09:30" });
    expect(isoToLocal("2026-11-14T16:00-0800")).toEqual({ date: "2026-11-14", time: "16:00" });
    expect(isoToLocal("2026-12-06T03:00:00Z")).toEqual({ date: "2026-12-05", time: "19:00" });
    expect(isoToLocal("2026-12-05")).toEqual({ date: "2026-12-05", time: null });
  });

  it("converts LA local to UTC (PST and PDT)", () => {
    expect(localToDate("2026-12-05", 19 * 60).toISOString()).toBe("2026-12-06T03:00:00.000Z");
    expect(localToDate("2026-07-04", 12 * 60).toISOString()).toBe("2026-07-04T19:00:00.000Z");
  });

  it("builds calendar links", () => {
    const e = { title: "Pickleball", date: "2026-12-05", startMin: 840, endMin: 960, location: "Dolores Park" };
    expect(googleCalendarUrl(e)).toContain("dates=20261205T220000Z%2F20261206T000000Z");
    const ics = buildICS({ ...e, uid: "x@y" });
    expect(ics).toContain("DTSTART:20261205T220000Z");
    expect(ics).toContain("LOCATION:Dolores Park");
  });
});
