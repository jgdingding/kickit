import { describe, expect, it } from "vitest";
import {
  addMinutesToTime,
  findBayAreaTheater,
  parseSerpApiShowtimes,
  parseShowtimeString,
} from "@/lib/movies-shared";
import {
  inspectRestaurantCsv,
  isMatchingPlace,
  normalizeGooglePlace,
  normalizeListType,
  normalizePriceTier,
  parseRestaurantCsv,
} from "@/lib/restaurants-shared";

describe("movies-shared", () => {
  it("parses showtime strings into 24h HH:mm", () => {
    expect(parseShowtimeString("7:15pm")).toBe("19:15");
    expect(parseShowtimeString("11:30 AM")).toBe("11:30");
    expect(parseShowtimeString("12:05pm")).toBe("12:05");
    expect(parseShowtimeString("12:15am")).toBe("00:15");
    expect(parseShowtimeString("19:45")).toBe("19:45");
    expect(parseShowtimeString("invalid")).toBeNull();
  });

  it("adds movie runtime minutes to start time", () => {
    expect(addMinutesToTime("19:30", 135)).toBe("21:45");
    expect(addMinutesToTime("23:00", 120)).toBe("01:00");
  });

  it("parses both theater-centric and movie-centric SerpApi showtimes", () => {
    const movieCentric = parseSerpApiShowtimes(
      {
        showtimes: [
          {
            day: "Today",
            date: "Dec 8",
            theaters: [
              {
                name: "AMC Metreon 16",
                address: "135 4th St, San Francisco",
                showing: [
                  { time: ["4:00pm", "7:30pm"], type: "Standard" },
                  { time: ["8:15pm"], type: "IMAX" },
                ],
              },
            ],
          },
        ],
      },
      { targetDate: "2026-12-08", fallbackMovie: "Dune" },
    );
    expect(movieCentric).toHaveLength(3);
    expect(movieCentric[0]).toMatchObject({ movieTitle: "Dune", theater: "AMC Metreon 16", startTime: "16:00", format: "Standard" });
    expect(movieCentric[2]).toMatchObject({ startTime: "20:15", format: "IMAX" });

    const theaterCentric = parseSerpApiShowtimes(
      {
        showtimes: [
          {
            day: "Wed",
            date: "Dec 9",
            movies: [
              { name: "Anora", showing: [{ time: ["6:45pm"], type: "35mm" }] },
              { name: "Sinners", showing: [{ time: ["9:00pm"] }] },
            ],
          },
        ],
      },
      { targetDate: "2026-12-09", fallbackTheater: "Roxie Theater" },
    );
    expect(theaterCentric.map((s) => `${s.movieTitle}@${s.startTime}`)).toEqual(["Anora@18:45", "Sinners@21:00"]);

    // Multi-day response returns only the matching day and empty for unposted dates.
    const multiDay = {
      showtimes: [
        { day: "Fri", date: "Dec 11", movies: [{ name: "Anora", showing: [{ time: ["5:00pm"] }] }] },
        { day: "Sat", date: "Dec 12", movies: [{ name: "Anora", showing: [{ time: ["7:30pm"] }] }] },
      ],
    };
    expect(parseSerpApiShowtimes(multiDay, { targetDate: "2026-12-12", fallbackTheater: "Roxie" })[0]?.startTime).toBe("19:30");
    expect(parseSerpApiShowtimes(multiDay, { targetDate: "2026-12-18", fallbackTheater: "Roxie" })).toEqual([]);
  });

  it("finds Bay Area theaters by name or substring", () => {
    const t = findBayAreaTheater("alamo drafthouse new mission");
    expect(t?.neighborhood).toBe("Mission");
    expect(t?.lat).toBeCloseTo(37.756, 2);
  });
});

describe("restaurants-shared", () => {
  const sampleBeliCsv = [
    "Restaurant Name,List,Score,Cuisine,Neighborhood,City,Price,Notes",
    'Nopa,Been,9.2,Californian,Alamo Square,San Francisco,$$$,"Best pork chop, great cocktails"',
    "San Ho Won,Want to Try,,Korean,Mission,San Francisco,$$$,Michelin bib",
    "Burma Superstar,Been,8.4,Burmese,Inner Richmond,San Francisco,$$,Tea leaf salad",
    "Nopa,Been,9.2,Californian,Alamo Square,San Francisco,$$$,Duplicate row",
  ].join("\n");

  it("auto-detects Beli CSV headers and parses Been vs Want to Try", () => {
    const info = inspectRestaurantCsv(sampleBeliCsv);
    expect(info.rowCount).toBe(4);
    expect(info.autoMapping.name).toBe(0);
    expect(info.autoMapping.listType).toBe(1);
    expect(info.autoMapping.rating).toBe(2);

    const rows = parseRestaurantCsv(sampleBeliCsv);
    expect(rows).toHaveLength(3); // deduplicated Nopa
    expect(rows[0]).toMatchObject({
      name: "Nopa",
      listType: "been",
      rating: 9.2,
      cuisine: "Californian",
      neighborhood: "Alamo Square",
      priceTier: "$$$",
      notes: "Best pork chop, great cocktails",
    });
    expect(rows[1]).toMatchObject({
      name: "San Ho Won",
      listType: "want_to_try",
      rating: null,
    });
  });

  it("supports custom column mapping overrides for arbitrary spreadsheets", () => {
    const customCsv = "Spot,Area,Vibe,Dollars\nTartine,Mission,Want to go,2\n";
    const rows = parseRestaurantCsv(customCsv, {
      mapping: { name: 0, neighborhood: 1, listType: 2, priceTier: 3 },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      name: "Tartine",
      neighborhood: "Mission",
      listType: "want_to_try",
      priceTier: "$$",
    });
  });

  it("normalizes Google Places results and price levels", () => {
    expect(normalizePriceTier("PRICE_LEVEL_EXPENSIVE")).toBe("$$$");
    expect(normalizePriceTier("2")).toBe("$$");
    expect(normalizeListType("Bookmarked")).toBe("want_to_try");
    expect(normalizeListType("Visited")).toBe("been");

    const place = normalizeGooglePlace({
      id: "ChIJ123",
      displayName: { text: "Mensho Tokyo SF" },
      shortFormattedAddress: "672 Geary St, San Francisco",
      location: { latitude: 37.7867, longitude: -122.4143 },
      rating: 4.56,
      userRatingCount: 2840,
      priceLevel: "PRICE_LEVEL_MODERATE",
      primaryTypeDisplayName: { text: "Ramen Restaurant" },
      googleMapsUri: "https://maps.google.com/?cid=123",
      editorialSummary: { text: "Rich tori paitan ramen." },
    });
    expect(place).toMatchObject({
      placeId: "ChIJ123",
      name: "Mensho Tokyo SF",
      cuisine: "Ramen Restaurant",
      rating: 4.6,
      reviewCount: 2840,
      priceTier: "$$",
      neighborhood: "San Francisco",
    });
  });

  it("rejects mismatched Google Places candidates when enriching a Google Maps pin", () => {
    expect(
      isMatchingPlace("Honeymood", 37.783, -122.4671, {
        name: "The Post Room",
        lat: 37.7889,
        lng: -122.4083,
      }),
    ).toBe(false);

    expect(
      isMatchingPlace("Honeymood", 37.783, -122.4671, {
        name: "Honeymood",
        lat: 37.7831,
        lng: -122.467,
      }),
    ).toBe(true);
  });
});
