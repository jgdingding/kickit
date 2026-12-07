import { eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { getDb, schema } from "@/db";
import { handle, HttpError, json, parseBody } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { isParticipant, requireParticipant } from "@/lib/hangouts";
import { defaultModuleForOptionType } from "@/lib/modules";
import { OptionBody } from "@/lib/validators";

type Ctx = { params: Promise<{ id: string }> };

export const POST = handle(async (req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const user = await getCurrentUser();
  await requireParticipant(id, user);
  const body = await parseBody(req, OptionBody);
  const db = await getDb();

  // Avoid duplicate event cards in the same hangout.
  if (body.eventId) {
    const existing = await db
      .select({ id: schema.options.id, eventId: schema.options.eventId })
      .from(schema.options)
      .where(eq(schema.options.hangoutId, id));
    const dup = existing.find((o) => o.eventId === body.eventId);
    if (dup) return json({ id: dup.id, duplicate: true });
  }

  const optionId = nanoid(12);
  let ownerId: string | null = null;
  if (body.type === "library") {
    ownerId = body.ownerId || user!.id;
    if (ownerId !== user!.id && !(await isParticipant(id, ownerId)))
      throw new HttpError(400, "That person isn't in this hangout");
  }
  await db.insert(schema.options).values({
    id: optionId,
    hangoutId: id,
    type: body.type,
    module: body.module ?? defaultModuleForOptionType(body.type),
    title: body.title,
    emoji: body.emoji || null,
    description: body.description || null,
    url: body.url || null,
    imageUrl: body.imageUrl || null,
    location: body.location || null,
    priceText: body.priceText || null,
    isFree: body.isFree ?? null,
    date: body.date || null,
    startTime: body.startTime || null,
    endTime: body.endTime || null,
    hasGear: body.hasGear,
    ownerId,
    eventId: body.eventId || null,
    metadata: body.metadata ?? null,
    addedBy: user!.id,
  });
  // Whoever adds something presumably likes it.
  await db.insert(schema.votes).values({ optionId, userId: user!.id, value: 2 });
  return json({ id: optionId }, { status: 201 });
});
