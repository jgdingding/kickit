import { describe, expect, it } from "vitest";
import { extractDetailsFromText, parseUnfurlHtml } from "@/lib/unfurl";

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
});
