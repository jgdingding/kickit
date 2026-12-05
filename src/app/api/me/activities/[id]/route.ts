import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { handle, HttpError, json, parseBody } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { ActivityBody } from "@/lib/validators";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = handle(async (req: Request, ctx: Ctx) => {
  const user = await getCurrentUser();
  if (!user) throw new HttpError(401, "Not signed in");
  const { id } = await ctx.params;
  const body = await parseBody(req, ActivityBody.partial());
  const db = await getDb();
  await db
    .update(schema.userActivities)
    .set(body)
    .where(and(eq(schema.userActivities.id, id), eq(schema.userActivities.userId, user.id)));
  return json({ ok: true });
});

export const DELETE = handle(async (_req: Request, ctx: Ctx) => {
  const user = await getCurrentUser();
  if (!user) throw new HttpError(401, "Not signed in");
  const { id } = await ctx.params;
  const db = await getDb();
  await db
    .delete(schema.userActivities)
    .where(and(eq(schema.userActivities.id, id), eq(schema.userActivities.userId, user.id)));
  return json({ ok: true });
});
