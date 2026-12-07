// Note: no `import "server-only"` here because CLI scripts (scrape, seed, migrate) import this too.
import path from "node:path";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "./schema";

export type DB = PostgresJsDatabase<typeof schema>;

const globalForDb = globalThis as unknown as { __dbPromise?: Promise<DB> };

/**
 * Returns a Drizzle client.
 * - DATABASE_URL set  -> real Postgres (Supabase in production, use the pooler URL).
 * - otherwise         -> embedded PGlite stored in ./.data/pglite (zero-setup local dev).
 *   Migrations are applied automatically for PGlite.
 */
export function getDb(): Promise<DB> {
  if (!globalForDb.__dbPromise) {
    globalForDb.__dbPromise = createDb().catch((err) => {
      globalForDb.__dbPromise = undefined;
      throw err;
    });
  }
  return globalForDb.__dbPromise;
}

async function createDb(): Promise<DB> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { default: postgres } = await import("postgres");
    const { drizzle } = await import("drizzle-orm/postgres-js");
    // prepare:false is required for Supabase's transaction pooler (port 6543).
    // Short idle_timeout & max_lifetime prevent warm Vercel Lambdas from writing to
    // half-open sockets that PgBouncer already closed (which otherwise hang until 504).
    const client = postgres(url, {
      prepare: false,
      max: 3,
      idle_timeout: 15,
      max_lifetime: 60 * 5,
      connect_timeout: 10,
    });
    return drizzle(client, { schema });
  }

  if (process.env.VERCEL) {
    throw new Error("DATABASE_URL is not set. Add your Supabase connection string in Vercel → Settings → Environment Variables.");
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const dataDir = process.env.PGLITE_DIR || path.join(process.cwd(), ".data", "pglite");
  const { mkdirSync } = await import("node:fs");
  mkdirSync(path.dirname(dataDir), { recursive: true });
  const client = new PGlite(dataDir);
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
  return db as unknown as DB;
}

export { schema };
