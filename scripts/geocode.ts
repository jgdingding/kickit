/**
 * Bulk-geocode upcoming event venues via Nominatim (cached in `venue_geocodes`).
 *   npm run geocode            # geocode up to 120 uncached venues
 *   npm run geocode -- --max 50
 */
import "./env";
import { geocodeMissingEvents } from "../src/lib/geocode";

function arg(name: string) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

async function main() {
  const maxNew = arg("max") ? Number(arg("max")) : 120;
  const res = await geocodeMissingEvents({ maxNew, timeBudgetMs: 10 * 60_000 });
  console.log("Done:", res);
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
