import { describe, expect, it } from "vitest";
import { formatLockedPlanText } from "@/lib/plan-share";

describe("formatLockedPlanText", () => {
  it("formats a standalone locked plan with emojis and details", () => {
    const text = formatLockedPlanText({
      hangoutTitle: "Dinner plans",
      date: "2026-12-12",
      startMin: 18 * 60 + 30,
      endMin: 20 * 60,
      lockedOptions: [
        {
          title: "Nopa",
          emoji: "🍽️",
          location: "560 Divisadero St, San Francisco",
          url: "https://maps.app.goo.gl/example",
          priceText: "$$$",
          isFree: false,
        },
      ],
      freeNames: ["Justin", "Maya", "Alex"],
      shareUrl: "https://kickit-one.vercel.app/h/abc123",
    });

    expect(text).toContain("🎉 It's a plan! Dinner plans");
    expect(text).toContain("📅 Saturday, Dec 12 · 6:30 PM – 8 PM");
    expect(text).toContain("🍽️ Nopa");
    expect(text).toContain("📍 560 Divisadero St, San Francisco");
    expect(text).toContain("💸 $$$");
    expect(text).toContain("👥 In: Justin, Maya, Alex");
    expect(text).toContain("🔗 Details & calendar: https://kickit-one.vercel.app/h/abc123");
  });

  it("formats a combined Dinner & a Movie lineup nicely", () => {
    const text = formatLockedPlanText({
      hangoutTitle: "Friday night out",
      date: "2026-12-12",
      startMin: 17 * 60 + 45,
      endMin: 21 * 60 + 45,
      lockedOptions: [
        { title: "San Ho Won", emoji: "🍽️", location: "Mission", url: null, priceText: "$$$", isFree: false },
        { title: "Dune: Part Two (IMAX)", emoji: "🎬", location: "AMC Metreon 16", url: null, priceText: null, isFree: false },
      ],
      freeNames: ["Justin", "Maya"],
      shareUrl: "https://kickit-one.vercel.app/h/xyz789",
    });

    expect(text).toContain("✨ The lineup:");
    expect(text).toContain("• 🍽️ San Ho Won (Mission)");
    expect(text).toContain("• 🎬 Dune: Part Two (IMAX) (AMC Metreon 16)");
    expect(text).toContain("👥 In: Justin, Maya");
  });
});
