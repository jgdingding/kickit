import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseDoTheBayDay } from "@/lib/scrapers/dothebay";
import { parseEventbrite } from "@/lib/scrapers/eventbrite";
import { parseFuncheapDay } from "@/lib/scrapers/funcheap";
import { parseSfStationDay } from "@/lib/scrapers/sfstation";
import { parseLooseTime, toNumber } from "@/lib/scrapers/util";
import { deriveLocation, sanitizeBayAreaCoords } from "@/lib/geo";
import { categorize, categorizeEvent } from "@/lib/categories";

const fixture = (name: string) => readFileSync(path.join(__dirname, "fixtures", name), "utf8");

describe("scrapers (against saved pages)", () => {
  it("funcheap: parses JSON-LD events with prices and times", () => {
    const list = parseFuncheapDay(fixture("funcheap_day.html"), "2026-12-05");
    expect(list.length).toBeGreaterThan(10);
    const first = list[0];
    expect(first.title).toMatch(/IlluminOdyssey/);
    expect(first.startTime).toBe("09:30");
    expect(first.priceMin).toBe(29);
    expect(first.address).toMatch(/San Mateo/);
    expect(list.some((e) => e.isFree)).toBe(true);
    expect(list.every((e) => e.date === "2026-12-05")).toBe(true);
  });

  it("eventbrite: parses __SERVER_DATA__ results with venue and time", () => {
    const list = parseEventbrite(fixture("eventbrite.html"));
    expect(list.length).toBeGreaterThan(10);
    const e = list.find((x) => x.title.includes("PRINCESS"))!;
    expect(e.date).toBe("2026-12-05");
    expect(e.startTime).toBe("21:30");
    expect(e.venue).toBe("OASIS");
    expect(e.lat).toBeCloseTo(37.77, 1);
    expect(e.lng).toBeCloseTo(-122.41, 1);
  });

  it("dothebay: parses microdata cards", () => {
    const list = parseDoTheBayDay(fixture("dothebay.html"), "2026-12-05");
    expect(list.length).toBeGreaterThan(10);
    const filoli = list.find((x) => x.title === "Holidays at Filoli")!;
    expect(filoli.date).toBe("2026-12-05");
    expect(filoli.startTime).toBe("16:00");
    expect(filoli.address).toMatch(/Woodside/);
    expect(filoli.url).toMatch(/^https:\/\/dothebay\.com\/events\//);
    expect(filoli.imageUrl).toMatch(/^https:/);
  });

  it("sfstation: parses microdata + loose time text", () => {
    const list = parseSfStationDay(fixture("sfstation.html"), "2026-12-04");
    expect(list.length).toBeGreaterThan(10);
    const bike = list.find((x) => x.title.includes("Bike Party"))!;
    expect(bike.venue).toBe("San Francisco Ferry Building");
    expect(bike.startTime).toBe("19:30");
    expect(bike.url).toMatch(/sfstation\.com\/.*-e\d+$/);
  });
});

describe("helpers", () => {
  it("parseLooseTime", () => {
    expect(parseLooseTime("7pm & 9:30pm")).toBe("19:00");
    expect(parseLooseTime("doors 8:30 PM")).toBe("20:30");
    expect(parseLooseTime("12am")).toBe("00:00");
    expect(parseLooseTime("noon-4")).toBe("12:00");
    expect(parseLooseTime("all day")).toBeNull();
    // Negative longitudes must keep their minus sign!
    expect(toNumber("-122.4144444")).toBeCloseTo(-122.4144, 4);
    expect(toNumber("$29.50")).toBe(29.5);
    expect(sanitizeBayAreaCoords(37.8591, 122.4853)).toEqual({ lat: 37.8591, lng: -122.4853 });
    expect(sanitizeBayAreaCoords(35.6762, 139.6503)).toBeNull();
  });

  it("deriveLocation", () => {
    expect(deriveLocation({ lat: 37.7719, lng: -122.4144 })).toMatchObject({ area: "San Francisco", neighborhood: "SoMa" });
    expect(deriveLocation({ address: "86 Canada Road, Woodside, CA" })).toMatchObject({ area: "Peninsula", neighborhood: "Woodside" });
    expect(deriveLocation({ address: "123 Main, South San Francisco" })).toMatchObject({ area: "Peninsula" });
    expect(deriveLocation({ address: "3000 20th St, San Francisco, CA 94110" })).toMatchObject({ neighborhood: "Mission" });
    expect(deriveLocation({ lat: 37.8044, lng: -122.2712 })).toMatchObject({ area: "East Bay", neighborhood: "Oakland" });
  });

  it("categorize", () => {
    expect(categorize("Stand-up comedy night")).toBe("comedy");
    expect(categorize("Holiday Night Market")).toBe("markets");
    expect(categorize("John Summit: CTRL ESCAPE Arena Tour", "Dance/Electronic")).toBe("music");
    // Daytime events & non-nightlife "clubs" should never be tagged nightlife.
    expect(categorizeEvent(["Saucony Demo Run", "Sunday Run Club"], { startTime: "09:15" })).toBe("sports");
    expect(categorizeEvent(["Weekend Drag Brunch"], { startTime: "11:00" })).toBe("food");
    expect(categorizeEvent(["Castro Art Mart", "Live Music and Drag Performances"], { startTime: "11:00" })).toBe("music");
    expect(categorizeEvent(["SF Techno Nightclub & DJ Set"], { startTime: "21:30" })).toBe("nightlife");
    expect(categorizeEvent(["Late-night Afterparty"], { startTime: "01:00" })).toBe("nightlife");
  });
});
