import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { handle, HttpError, json, parseBody } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { requireParticipant } from "@/lib/hangouts";

type Ctx = { params: Promise<{ id: string; optionId: string }> };

/** value: 2 = love, 1 = ok, -2 = nope, 0 = clear my vote */
const Body = z.object({ value: z.union([z.literal(2), z.literal(1), z.literal(-2), z.literal(0)]) });

export const PUT = handle(async (req: Request, ctx: Ctx) => {
  const { id, optionId } = await ctx.params;
  const user = await getCurrentUser();
  await requireParticipant(id, user);
  const { value } = await parseBody(req, Body);
  const db = await getDb();

  const [opt] = await db
    .select({ id: schema.options.id })
    .from(schema.options)
    .where(and(eq(schema.options.id, optionId), eq(schema.options.hangoutId, id)))
    .limit(1);
  if (!opt) throw new HttpError(404, "Option not found");

  if (value === 0) {
    await db
      .delete(schema.votes)
      .where(and(eq(schema.votes.optionId, optionId), eq(schema.votes.userId, user!.id)));
  } else {
    await db
      .insert(schema.votes)
      .values({ optionId, userId: user!.id, value })
      .onConflictDoUpdate({ target: [schema.votes.optionId, schema.votes.userId], set: { value } });
  }
  return json({ ok: true });
});
