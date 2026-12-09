import { inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { requireAdmin } from "@/lib/admin";
import { handle, HttpError, json, parseBody } from "@/lib/api";

const DeleteUsersBody = z.object({
  userIds: z.array(z.string().min(1)).min(1).max(200),
});

export const DELETE = handle(async (req: Request) => {
  const admin = await requireAdmin();
  const { userIds } = await parseBody(req, DeleteUsersBody);
  const uniqueIds = Array.from(new Set(userIds));
  const safeIds = uniqueIds.filter((id) => id !== admin.id);
  if (safeIds.length === 0) {
    throw new HttpError(400, "You cannot delete your own admin account");
  }

  const db = await getDb();
  const deleted = await db
    .delete(schema.users)
    .where(inArray(schema.users.id, safeIds))
    .returning({ id: schema.users.id });

  return json({
    deleted: deleted.length,
    skippedSelf: uniqueIds.length - safeIds.length,
  });
});
