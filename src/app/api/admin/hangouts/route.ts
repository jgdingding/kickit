import { inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { requireAdmin } from "@/lib/admin";
import { handle, json, parseBody } from "@/lib/api";

const DeleteHangoutsBody = z.object({
  hangoutIds: z.array(z.string().min(1)).min(1).max(200),
});

export const DELETE = handle(async (req: Request) => {
  await requireAdmin();
  const { hangoutIds } = await parseBody(req, DeleteHangoutsBody);
  const uniqueIds = Array.from(new Set(hangoutIds));

  const db = await getDb();
  const deleted = await db
    .delete(schema.hangouts)
    .where(inArray(schema.hangouts.id, uniqueIds))
    .returning({ id: schema.hangouts.id });

  return json({ deleted: deleted.length });
});
