import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { pruneOldEvents, upsertEvents } from "@/lib/events";
import { geocodeMissingEvents } from "@/lib/geocode";
import { addDays, todayLA } from "@/lib/time";
import { dothebay } from "./dothebay";
import { edmtrain } from "./edmtrain";
import { eventbrite } from "./eventbrite";
import { funcheap } from "./funcheap";
import { sfstation } from "./sfstation";
import { ticketmaster } from "./ticketmaster";
import type { Scraper } from "./types";

export const SCRAPERS: Scraper[] = [funcheap, eventbrite, dothebay, sfstation, ticketmaster, edmtrain];

export type ScrapeSummary = {
  source: string;
  status: "ok" | "error" | "skipped";
  count: number;
  error?: string;
  ms: number;
};

/**
 * Runs every enabled scraper in parallel. One failing source never blocks others.
 * Results are upserted on (source, source_id) and logged to `scrape_runs`.
 */
export async function runScrapers(opts: { days?: number; only?: string[]; log?: (m: string) => void } = {}) {
  const log = opts.log ?? ((m: string) => console.log(`[scrape] ${m}`));
  const n = Math.max(1, Math.min(opts.days ?? 10, 21));
  const today = todayLA();
  const days = Array.from({ length: n }, (_, i) => addDays(today, i));
  const db = await getDb();

  const selected = SCRAPERS.filter((s) => !opts.only?.length || opts.only.includes(s.name));
  const summaries = await Promise.all(
    selected.map(async (s): Promise<ScrapeSummary> => {
      const t0 = Date.now();
      if (!s.enabled()) return { source: s.name, status: "skipped", count: 0, ms: 0, error: "missing API key" };
      const [run] = await db.insert(schema.scrapeRuns).values({ source: s.name }).returning({ id: schema.scrapeRuns.id });
      try {
        const found = await s.scrape({ days, log });
        const inRange = found.filter((e) => e.date >= today && e.date <= days[days.length - 1]);
        const count = await upsertEvents(inRange);
        await db
          .update(schema.scrapeRuns)
          .set({ finishedAt: new Date(), count })
          .where(eq(schema.scrapeRuns.id, run.id));
        log(`${s.name}: ${count} events`);
        return { source: s.name, status: "ok", count, ms: Date.now() - t0 };
      } catch (err) {
        const message = (err as Error).message ?? String(err);
        await db
          .update(schema.scrapeRuns)
          .set({ finishedAt: new Date(), error: message.slice(0, 500) })
          .where(eq(schema.scrapeRuns.id, run.id));
        log(`${s.name}: FAILED ${message}`);
        return { source: s.name, status: "error", count: 0, error: message, ms: Date.now() - t0 };
      }
    }),
  );

  await pruneOldEvents();
  try {
    await geocodeMissingEvents({ maxNew: 18, timeBudgetMs: 25_000, log });
  } catch (err) {
    log(`geocode skipped: ${(err as Error).message}`);
  }
  return summaries;
}
