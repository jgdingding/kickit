import { lt } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireAdmin } from "@/lib/admin";
import { handle, json } from "@/lib/api";

export const DELETE = handle(async (req: Request) => {
  await requireAdmin();
  const url = new URL(req.url);
  const expiredOnly = url.searchParams.get("expiredOnly") === "1";

  const db = await getDb();
  const deleted = expiredOnly
    ? await db.delete(schema.apiCache).where(lt(schema.apiCache.expiresAt, new Date())).returning({ key: schema.apiCache.key })
    : await db.delete(schema.apiCache).returning({ key: schema.apiCache.key });

  return json({ ok: true, deleted: deleted.length });
});
