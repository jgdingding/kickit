import { and, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { handle, HttpError, json } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { getHangoutOr404 } from "@/lib/hangouts";

type Ctx = { params: Promise<{ id: string; userId: string }> };

/** Host-only: remove a guest from the hangout (along with their votes on this hangout). */
export const DELETE = handle(async (_req: Request, ctx: Ctx) => {
  const { id, userId } = await ctx.params;
  const me = await getCurrentUser();
  const h = await getHangoutOr404(id);
  if (!me || me.id !== h.hostId) throw new HttpError(403, "Only the host can remove guests");
  if (userId === h.hostId) throw new HttpError(400, "The host can't be removed");

  const db = await getDb();
  const hangoutOptions = await db
    .select({ id: schema.options.id })
    .from(schema.options)
    .where(eq(schema.options.hangoutId, id));
  const optionIds = hangoutOptions.map((o) => o.id);

  if (optionIds.length) {
    await db
      .delete(schema.votes)
      .where(and(inArray(schema.votes.optionId, optionIds), eq(schema.votes.userId, userId)));
  }

  await db
    .delete(schema.participants)
    .where(and(eq(schema.participants.hangoutId, id), eq(schema.participants.userId, userId)));

  return json({ ok: true });
});
