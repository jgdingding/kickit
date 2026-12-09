import { describe, expect, it } from "vitest";
import {
  addMinutesToTime,
  fandangoShowtimesUrl,
  findBayAreaTheater,
  googleShowtimesUrl,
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

  it("builds Google Showtimes and ZIP-based Fandango lookup URLs", () => {
    expect(googleShowtimesUrl({ movie: "Dune", theater: "AMC Metreon 16", date: "2026-12-12" })).toBe(
      "https://www.google.com/search?q=Dune%20AMC%20Metreon%2016%20Dec%2012%20showtimes",
    );
    expect(googleShowtimesUrl({ movie: "Sinners", date: "2026-12-08" })).toBe(
      "https://www.google.com/search?q=Sinners%20San%20Francisco%20Bay%20Area%20Dec%208%20showtimes",
    );
    expect(googleShowtimesUrl({ theater: "Roxie Theater" })).toBe(
      "https://www.google.com/search?q=Roxie%20Theater%20movie%20showtimes",
    );
    expect(googleShowtimesUrl({ date: "2026-12-12" })).toBe(
      "https://www.google.com/search?q=San%20Francisco%20Bay%20Area%20Dec%2012%20movie%20showtimes",
    );

    expect(fandangoShowtimesUrl({ theater: "Cinemark Century San Mateo 12" })).toBe(
      "https://www.fandango.com/94401_movietimes",
    );
    expect(fandangoShowtimesUrl({ theater: "AMC Metreon 16" })).toBe(
      "https://www.fandango.com/94103_movietimes",
    );
    expect(fandangoShowtimesUrl({})).toBe("https://www.fandango.com/94102_movietimes");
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
