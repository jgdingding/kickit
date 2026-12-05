/**
 * Applies SQL migrations in ./drizzle.
 * - With DATABASE_URL (or DIRECT_URL): migrates that Postgres (e.g. Supabase). Runs during Vercel builds.
 * - Without: initializes the local PGlite database in ./.data/pglite.
 */
import "./env";
import path from "node:path";

async function main() {
  const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
  const migrationsFolder = path.join(process.cwd(), "drizzle");
  if (url) {
    const { default: postgres } = await import("postgres");
    const { drizzle } = await import("drizzle-orm/postgres-js");
    const { migrate } = await import("drizzle-orm/postgres-js/migrator");
    const client = postgres(url, { prepare: false, max: 1 });
    await migrate(drizzle(client), { migrationsFolder });
    await client.end();
    console.log("✓ Migrated Postgres");
  } else if (process.env.VERCEL) {
    throw new Error("DATABASE_URL / DIRECT_URL must be set on Vercel (Supabase connection strings).");
  } else {
    const { getDb } = await import("../src/db");
    await getDb(); // auto-migrates PGlite
    console.log("✓ Local PGlite database ready (.data/pglite)");
  }
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
