import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { handle, HttpError, json, parseBody } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { getHangoutOr404, getHangoutState } from "@/lib/hangouts";
import { daysBetween } from "@/lib/time";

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
  /** Lock in a plan, or pass null to reopen. */
  lock: z
    .object({
      optionId: z.string().nullable(),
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
  if (!user || user.id !== h.hostId) throw new HttpError(403, "Only the host can edit this hangout");
  const body = await parseBody(req, PatchBody);

  const update: Partial<typeof schema.hangouts.$inferInsert> = {};
  if (body.title !== undefined) update.title = body.title;
  if (body.description !== undefined) update.description = body.description ?? null;
  if (body.startDate) update.startDate = body.startDate;
  if (body.endDate) update.endDate = body.endDate;
  if (body.dayStartMin !== undefined) update.dayStartMin = body.dayStartMin;
  if (body.dayEndMin !== undefined) update.dayEndMin = body.dayEndMin;
  if (body.minDurationMin !== undefined) update.minDurationMin = body.minDurationMin;

  const start = update.startDate ?? h.startDate;
  const end = update.endDate ?? h.endDate;
  if (end < start || daysBetween(start, end) > 13) throw new HttpError(400, "Invalid date range");
  if ((update.dayEndMin ?? h.dayEndMin) <= (update.dayStartMin ?? h.dayStartMin))
    throw new HttpError(400, "Invalid daily hours");

  if (body.lock === null) {
    Object.assign(update, {
      status: "open",
      lockedOptionId: null,
      lockedDate: null,
      lockedStartMin: null,
      lockedEndMin: null,
    });
  } else if (body.lock) {
    Object.assign(update, {
      status: "locked",
      lockedOptionId: body.lock.optionId,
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
