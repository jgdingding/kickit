import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { handle, HttpError, json } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";

type Ctx = { params: Promise<{ id: string }> };

export const DELETE = handle(async (_req: Request, ctx: Ctx) => {
  const user = await getCurrentUser();
  if (!user) throw new HttpError(401, "Sign in first");
  const { id } = await ctx.params;
  const db = await getDb();
  await db
    .delete(schema.userRestaurants)
    .where(and(eq(schema.userRestaurants.id, id), eq(schema.userRestaurants.userId, user.id)));
  return json({ ok: true });
});
