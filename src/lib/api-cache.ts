import { and, eq, gt, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";

export function currentMonthKey(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export async function getCached<T>(key: string): Promise<T | null> {
  const db = await getDb();
  const [row] = await db
    .select({ payload: schema.apiCache.payload })
    .from(schema.apiCache)
    .where(and(eq(schema.apiCache.key, key), gt(schema.apiCache.expiresAt, new Date())))
    .limit(1);
  return row ? (row.payload as T) : null;
}

export async function setCached(key: string, provider: string, payload: unknown, ttlSeconds: number): Promise<void> {
  const db = await getDb();
  const expiresAt = new Date(Date.now() + ttlSeconds * 1000);
  await db
    .insert(schema.apiCache)
    .values({ key, provider, payload, expiresAt })
    .onConflictDoUpdate({
      target: schema.apiCache.key,
      set: { payload, expiresAt, createdAt: new Date() },
    });
}

export async function getMonthlyUsage(provider: string): Promise<{ month: string; calls: number }> {
  const month = currentMonthKey();
  const db = await getDb();
  const [row] = await db
    .select({ calls: schema.apiUsage.calls })
    .from(schema.apiUsage)
    .where(and(eq(schema.apiUsage.provider, provider), eq(schema.apiUsage.month, month)))
    .limit(1);
  return { month, calls: row?.calls ?? 0 };
}

export async function incrementMonthlyUsage(provider: string): Promise<number> {
  const month = currentMonthKey();
  const db = await getDb();
  const [row] = await db
    .insert(schema.apiUsage)
    .values({ provider, month, calls: 1 })
    .onConflictDoUpdate({
      target: [schema.apiUsage.provider, schema.apiUsage.month],
      set: { calls: sql`${schema.apiUsage.calls} + 1` },
    })
    .returning({ calls: schema.apiUsage.calls });
  return row?.calls ?? 1;
}

export async function checkQuota(provider: string, limit: number): Promise<{ allowed: boolean; used: number; limit: number }> {
  const { calls } = await getMonthlyUsage(provider);
  return { allowed: calls < limit, used: calls, limit };
}
