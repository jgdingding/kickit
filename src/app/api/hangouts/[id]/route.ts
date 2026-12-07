import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { handle, HttpError, json, parseBody } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { getHangoutOr404, getHangoutState, isParticipant } from "@/lib/hangouts";
import { normalizeMealType, normalizeModules } from "@/lib/modules";
import { daysBetween } from "@/lib/time";
import { HangoutModuleSchema, MealTypeSchema } from "@/lib/validators";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handle(async (_req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const user = await getCurrentUser();
  return json(await getHangoutState(id, user));
});

const PatchBody = z.object({
  title: z.string().trim().min(1).max(80).optional(),
  description: z.string().trim().max(500).nullish(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  dayStartMin: z.number().int().min(0).max(1440).optional(),
  dayEndMin: z.number().int().min(0).max(1440).optional(),
  minDurationMin: z.number().int().min(30).max(720).optional(),
  modules: z.array(HangoutModuleSchema).min(1).max(3).optional(),
  preferredTheaters: z.array(z.string().trim().min(1).max(120)).max(20).optional(),
  mealType: MealTypeSchema.nullable().optional(),
  /** Lock in a plan, or pass null to reopen. */
  lock: z
    .object({
      optionId: z.string().nullable(),
      optionIds: z.array(z.string()).optional(),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      startMin: z.number().int().min(0).max(1440),
      endMin: z.number().int().min(0).max(1440 + 360),
    })
    .nullable()
    .optional(),
});

export const PATCH = handle(async (req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const user = await getCurrentUser();
  const h = await getHangoutOr404(id);
  const body = await parseBody(req, PatchBody);

  // Any participant can update preferred theaters or meal time collaboratively;
  // everything else is host-only.
  const onlyCollabPrefs =
    (body.preferredTheaters !== undefined || body.mealType !== undefined) &&
    body.title === undefined &&
    body.description === undefined &&
    body.startDate === undefined &&
    body.endDate === undefined &&
    body.dayStartMin === undefined &&
    body.dayEndMin === undefined &&
    body.minDurationMin === undefined &&
    body.modules === undefined &&
    body.lock === undefined;

  if (onlyCollabPrefs) {
    if (!user || !(await isParticipant(id, user.id))) throw new HttpError(403, "Join this hangout first");
  } else if (!user || user.id !== h.hostId) {
    throw new HttpError(403, "Only the host can edit this hangout");
  }

  const update: Partial<typeof schema.hangouts.$inferInsert> = {};
  if (body.title !== undefined) update.title = body.title;
  if (body.description !== undefined) update.description = body.description ?? null;
  if (body.startDate) update.startDate = body.startDate;
  if (body.endDate) update.endDate = body.endDate;
  if (body.dayStartMin !== undefined) update.dayStartMin = body.dayStartMin;
  if (body.dayEndMin !== undefined) update.dayEndMin = body.dayEndMin;
  if (body.minDurationMin !== undefined) update.minDurationMin = body.minDurationMin;
  if (body.modules !== undefined) update.modules = normalizeModules(body.modules);
  if (body.preferredTheaters !== undefined) update.preferredTheaters = [...new Set(body.preferredTheaters)];
  if (body.mealType !== undefined) update.mealType = normalizeMealType(body.mealType);

  const start = update.startDate ?? h.startDate;
  const end = update.endDate ?? h.endDate;
  if (end < start || daysBetween(start, end) > 13) throw new HttpError(400, "Invalid date range");
  if ((update.dayEndMin ?? h.dayEndMin) <= (update.dayStartMin ?? h.dayStartMin))
    throw new HttpError(400, "Invalid daily hours");

  if (body.lock === null) {
    Object.assign(update, {
      status: "open",
      lockedOptionId: null,
      lockedOptionIds: [],
      lockedDate: null,
      lockedStartMin: null,
      lockedEndMin: null,
    });
  } else if (body.lock) {
    const ids = body.lock.optionIds?.length
      ? body.lock.optionIds
      : body.lock.optionId
        ? [body.lock.optionId]
        : [];
    Object.assign(update, {
      status: "locked",
      lockedOptionId: ids[0] ?? null,
      lockedOptionIds: ids,
      lockedDate: body.lock.date,
      lockedStartMin: body.lock.startMin,
      lockedEndMin: body.lock.endMin,
    });
  }

  const db = await getDb();
  await db.update(schema.hangouts).set(update).where(eq(schema.hangouts.id, id));
  return json({ ok: true });
});

export const DELETE = handle(async (_req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const user = await getCurrentUser();
  const h = await getHangoutOr404(id);
  if (!user || user.id !== h.hostId) throw new HttpError(403, "Only the host can delete this hangout");
  const db = await getDb();
  await db.delete(schema.hangouts).where(eq(schema.hangouts.id, id));
  return json({ ok: true });
});
