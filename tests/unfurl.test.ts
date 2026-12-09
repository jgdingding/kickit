import { describe, expect, it } from "vitest";
import { extractDetailsFromText, extractDetailsFromUrl, parseUnfurlHtml } from "@/lib/unfurl";

describe("unfurl", () => {
  it("extracts title, caption, date, time, location, and image from Instagram OpenGraph HTML", () => {
    const html = `<html><head>
      <meta property="og:site_name" content="Instagram" />
      <meta property="og:image" content="https://cdn.example.com/froyo.jpg" />
      <meta property="og:title" content="room sf on Instagram: &quot;@room.sf and @toyou.sf are teaming up for a pop-up hosted at @papersoncoffee on Sunday, 12/6! There will be pastries.&quot;" />
      <meta property="og:description" content="680 likes, 9 comments - room.sf on November 29, 2026: &quot;@room.sf and @toyou.sf are teaming up for a pop-up hosted at @papersoncoffee on Sunday, 12/6! There will be pastries, fro-yo, and a special collab chef’s choice sundae.

Tickets for fro-yo will be honored from 12-3pm and from 3-4:30pm no tickets are required. RSVP via Partiful opens on 12/2 at 10am. #froyo #bayareaeats&quot;." />
      <title>Instagram</title>
    </head></html>`;

    const res = parseUnfurlHtml(html, "https://www.instagram.com/p/DgX_8-Bm4QJ/", "2026-12-06");
    expect(res.title).toBe("@room.sf and @toyou.sf are teaming up for a pop-up hosted at @papersoncoffee on Sunday, 12/6!");
    expect(res.description).toContain("Tickets for fro-yo will be honored from 12-3pm");
    expect(res.description).not.toContain("680 likes");
    expect(res.imageUrl).toBe("https://cdn.example.com/froyo.jpg");
    expect(res.date).toBe("2026-12-06");
    expect(res.startTime).toBe("12:00");
    expect(res.endTime).toBe("15:00");
    expect(res.location).toBe("@papersoncoffee");
  });

  it("never fills generic boilerplate site names like 'Instagram' as the title", () => {
    const html = `<html><head><title>Instagram</title></head></html>`;
    const res = parseUnfurlHtml(html, "https://www.instagram.com/p/private123/", "2026-12-06");
    expect(res.title).toBeNull();
  });

  it("parses dates, time ranges, addresses, and prices from free-form text", () => {
    const d = extractDetailsFromText(
      "Holiday Night Market on Dec 12th, 6:30-10pm 📍 1234 Valencia St. Free admission!",
      "2026-12-06",
    );
    expect(d).toMatchObject({
      date: "2026-12-12",
      startTime: "18:30",
      endTime: "22:00",
      location: "1234 Valencia St",
      isFree: true,
      priceText: "Free",
    });

    const d2 = extractDetailsFromText("Tasting popup 10-2pm, tickets $25-$40", "2026-12-06");
    expect(d2).toMatchObject({
      startTime: "10:00",
      endTime: "14:00",
      priceText: "$25–$40",
      isFree: false,
    });
  });

  it("extracts place name, city, and coords from Google Maps canonical URLs and ignores generic Google Maps OG boilerplate", () => {
    const mapsUrl =
      "https://www.google.com/maps/place/Pineapple+King+Bakery+-+San+Francisco/@37.763061,-122.4798128,16.03z/data=!4m6!3m5!1s0x808587657d6e6007:0xbf8260323811d52a!8m2!3d37.7634119!4d-122.4784666";
    const hints = extractDetailsFromUrl(mapsUrl);
    expect(hints).toMatchObject({
      title: "Pineapple King Bakery",
      location: "San Francisco",
      kind: "google_maps",
    });
    expect(hints.lat).toBeCloseTo(37.7634, 3);
    expect(hints.lng).toBeCloseTo(-122.4785, 3);

    const html = `<html><head>
      <title>Google Maps</title>
      <meta property="og:title" content="Google Maps" />
      <meta property="og:description" content="Find local businesses, view maps and get driving directions in Google Maps." />
      <meta property="og:image" content="https://maps.google.com/maps/api/staticmap?center=37.76,-122.48" />
    </head></html>`;
    const parsed = parseUnfurlHtml(html, mapsUrl, "2026-12-06");
    expect(parsed.title).toBe("Pineapple King Bakery");
    expect(parsed.location).toBe("San Francisco");
    expect(parsed.description).toBeNull();
    expect(parsed.imageUrl).toBeNull();
  });

  it("extracts movie title, date, and theater hint from Regal and AMC URLs", () => {
    const regal = extractDetailsFromUrl(
      "https://www.regmovies.com/movies/the-hunger-games-sunrise-on-the-reaping-ho00022465?date=12-06-2026&site=1464&id=115952",
    );
    expect(regal).toMatchObject({
      title: "The Hunger Games Sunrise on the Reaping",
      location: "Regal Cinemas",
      date: "2026-12-06",
      kind: "movie",
    });

    const amc = extractDetailsFromUrl(
      "https://www.amctheatres.com/movies/dune-part-two-68421?date=2026-12-12",
    );
    expect(amc).toMatchObject({
      title: "Dune Part Two",
      location: "AMC Theatres",
      date: "2026-12-12",
      kind: "movie",
    });

    const fandangoMovie = extractDetailsFromUrl(
      "https://www.fandango.com/sinners-2025-237645/movie-overview?date=2026-12-12",
    );
    expect(fandangoMovie).toMatchObject({
      title: "Sinners",
      date: "2026-12-12",
      kind: "movie",
    });

    const fandangoTheater = extractDetailsFromUrl(
      "https://www.fandango.com/amc-metreon-16-aaecw/theater-page?sdate=2026-12-12+19:30",
    );
    expect(fandangoTheater).toMatchObject({
      title: null,
      location: "AMC Metreon 16",
      date: "2026-12-12",
      startTime: "19:30",
      kind: "movie",
    });

    const roxie = extractDetailsFromUrl("https://roxie.com/film/anora/");
    expect(roxie).toMatchObject({
      title: "Anora",
      location: "Roxie Theater",
      kind: "movie",
    });
  });

  it("parses schema.org Restaurant JSON-LD from restaurant websites", () => {
    const html = `<html><head>
      <title>Nopa SF</title>
      <script type="application/ld+json">${JSON.stringify({
        "@context": "https://schema.org",
        "@type": "Restaurant",
        name: "Nopa",
        servesCuisine: ["Californian", "American"],
        priceRange: "$$$",
        address: { streetAddress: "560 Divisadero St", addressLocality: "San Francisco", addressRegion: "CA" },
        description: "Organic wood-fired cuisine and craft cocktails.",
      })}</script>
    </head></html>`;
    const parsed = parseUnfurlHtml(html, "https://www.nopasf.com", "2026-12-06");
    expect(parsed).toMatchObject({
      title: "Nopa",
      location: "560 Divisadero St, San Francisco, CA",
      priceText: "$$$",
    });
    expect(parsed.description).toContain("Californian");
  });
});
