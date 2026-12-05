import { connection } from "next/server";
import { handle, HttpError, json } from "@/lib/api";
import { runScrapers } from "@/lib/scrapers";

/**
 * Daily scrape. Vercel Cron calls this with `Authorization: Bearer $CRON_SECRET`.
 * Locally (no CRON_SECRET set) it can be triggered by visiting the URL.
 * Optional query: ?days=10&only=funcheap,eventbrite
 */
export const GET = handle(async (req: Request) => {
  await connection();
  const secret = process.env.CRON_SECRET;
  if (secret) {
    if (req.headers.get("authorization") !== `Bearer ${secret}`) throw new HttpError(401, "Unauthorized");
  } else if (process.env.NODE_ENV === "production") {
    throw new HttpError(503, "Set CRON_SECRET to enable scraping in production");
  }

  const sp = new URL(req.url).searchParams;
  const summaries = await runScrapers({
    days: sp.get("days") ? Number(sp.get("days")) : undefined,
    only: sp.get("only")?.split(",").filter(Boolean),
  });
  return json({ ok: true, summaries });
});
