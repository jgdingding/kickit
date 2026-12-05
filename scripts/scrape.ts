/**
 * Scrape event listings into the database.
 *   npm run scrape                 # all sources, next 10 days
 *   npm run scrape -- --days 14 --only funcheap,eventbrite
 *
 * Local PGlite can only be opened by one process. If `npm run dev` is running,
 * this script asks the dev server to scrape instead of opening the DB itself.
 */
import "./env";

function arg(name: string) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

async function main() {
  const days = arg("days");
  const only = arg("only");
  const port = process.env.PORT || "3000";

  if (!process.env.DATABASE_URL) {
    const qs = new URLSearchParams();
    if (days) qs.set("days", days);
    if (only) qs.set("only", only);
    const url = `http://localhost:${port}/api/cron/scrape?${qs}`;
    const up = await fetch(`http://localhost:${port}/api/me`, { signal: AbortSignal.timeout(1500) }).then(
      () => true,
      () => false,
    );
    if (up) {
      console.log(`Dev server detected; scraping via ${url} …`);
      const res = await fetch(url, {
        headers: process.env.CRON_SECRET ? { Authorization: `Bearer ${process.env.CRON_SECRET}` } : {},
        signal: AbortSignal.timeout(5 * 60_000),
      });
      console.log(JSON.stringify(await res.json(), null, 2));
      return;
    }
  }

  const { runScrapers } = await import("../src/lib/scrapers");
  const summaries = await runScrapers({
    days: days ? Number(days) : undefined,
    only: only?.split(","),
  });
  console.table(summaries.map(({ source, status, count, ms, error }) => ({ source, status, count, ms, error: error ?? "" })));
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
