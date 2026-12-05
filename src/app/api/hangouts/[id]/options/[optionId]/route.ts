import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { handle, HttpError, json } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { requireParticipant } from "@/lib/hangouts";

type Ctx = { params: Promise<{ id: string; optionId: string }> };

/** The person who added an option, or the host, can remove it. */
export const DELETE = handle(async (_req: Request, ctx: Ctx) => {
  const { id, optionId } = await ctx.params;
  const user = await getCurrentUser();
  const h = await requireParticipant(id, user);
  const db = await getDb();
  const [opt] = await db
    .select()
    .from(schema.options)
    .where(and(eq(schema.options.id, optionId), eq(schema.options.hangoutId, id)))
    .limit(1);
  if (!opt) throw new HttpError(404, "Option not found");
  if (opt.addedBy !== user!.id && h.hostId !== user!.id)
    throw new HttpError(403, "Only the person who added this (or the host) can remove it");
  await db.delete(schema.options).where(eq(schema.options.id, optionId));
  return json({ ok: true });
});
