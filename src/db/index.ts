// Note: no `import "server-only"` here because CLI scripts (scrape, seed, migrate) import this too.
import path from "node:path";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import * as schema from "./schema";

export type DB = NodePgDatabase<typeof schema>;

const globalForDb = globalThis as unknown as { __dbPromise?: Promise<DB> };

function preparePgConnection(rawUrl: string): { connectionString: string; ssl?: { rejectUnauthorized: false } } {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase();
    const isLocal = host === "localhost" || host === "127.0.0.1" || host === "::1";
    const sslMode = u.searchParams.get("sslmode")?.toLowerCase();
    if (isLocal || sslMode === "disable") {
      return { connectionString: rawUrl };
    }
    // Strip sslmode from query string so pg-connection-string doesn't force strict CA verification
    // over Supabase Supavisor's pooler certificate chain, while still enforcing TLS.
    u.searchParams.delete("sslmode");
    return { connectionString: u.toString(), ssl: { rejectUnauthorized: false } };
  } catch {
    return { connectionString: rawUrl };
  }
}

/**
 * Returns a Drizzle client.
 * - DATABASE_URL set  -> real Postgres via node-postgres Pool + Vercel attachDatabasePool
 *                        (safely drains idle sockets before Fluid Compute suspends containers).
 * - otherwise         -> embedded PGlite stored in ./.data/pglite (zero-setup local dev).
 *                        Migrations are applied automatically for PGlite.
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
    const { Pool } = await import("pg");
    const { drizzle } = await import("drizzle-orm/node-postgres");
    const { connectionString, ssl } = preparePgConnection(url);
    const pool = new Pool({
      connectionString,
      ssl,
      max: 5,
      idleTimeoutMillis: 5_000,
      connectionTimeoutMillis: 10_000,
      query_timeout: 15_000,
      allowExitOnIdle: true,
    });
    pool.on("error", (err) => {
      console.error("[db] idle client error:", err.message);
    });
    if (process.env.VERCEL) {
      const { attachDatabasePool } = await import("@vercel/functions");
      attachDatabasePool(pool);
    }
    return drizzle(pool, { schema });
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
