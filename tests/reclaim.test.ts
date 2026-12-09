import { describe, expect, it } from "vitest";
import { namesMatchForReclaim } from "@/lib/reclaim";

describe("namesMatchForReclaim", () => {
  it("matches exact, case-insensitive, punctuation-insensitive, first-name, and 1-typo names", () => {
    expect(namesMatchForReclaim("Alex", "alex")).toBe(true);
    expect(namesMatchForReclaim("Alex D.", "Alex D")).toBe(true);
    expect(namesMatchForReclaim("Alex", "Alex Ding")).toBe(true);
    expect(namesMatchForReclaim("Alex Ding", "Alex")).toBe(true);
    expect(namesMatchForReclaim("Jstin", "Justin")).toBe(true);
    expect(namesMatchForReclaim("Justn", "Justin D.")).toBe(true);
  });

  it("rejects short probes and unrelated names", () => {
    expect(namesMatchForReclaim("A", "Alex")).toBe(false);
    expect(namesMatchForReclaim("Bob", "Alex")).toBe(false);
    expect(namesMatchForReclaim("Maya", "Sam")).toBe(false);
    expect(namesMatchForReclaim("Jst", "Justin")).toBe(false);
  });
});
