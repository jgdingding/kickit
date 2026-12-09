import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import type { OptionMetadata } from "@/db/schema";
import { handle, HttpError, json, parseBody } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { requireParticipant } from "@/lib/hangouts";

type Ctx = { params: Promise<{ id: string; optionId: string }> };

const PatchBody = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  url: z
    .string()
    .trim()
    .max(500)
    .refine((v) => v === "" || /^https?:\/\//i.test(v), "URL must start with http(s)://")
    .nullable()
    .optional(),
  imageUrl: z.string().trim().max(500).nullable().optional(),
  location: z.string().trim().max(200).nullable().optional(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  startTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .nullable()
    .optional(),
  endTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .nullable()
    .optional(),
  metadata: z.record(z.string(), z.unknown()).nullable().optional(),
});

/** The person who added an option, or the host, can edit it. */
export const PATCH = handle(async (req: Request, ctx: Ctx) => {
  const { id, optionId } = await ctx.params;
  const user = await getCurrentUser();
  const h = await requireParticipant(id, user);
  const body = await parseBody(req, PatchBody);

  const db = await getDb();
  const [opt] = await db
    .select()
    .from(schema.options)
    .where(and(eq(schema.options.id, optionId), eq(schema.options.hangoutId, id)))
    .limit(1);
  if (!opt) throw new HttpError(404, "Option not found");
  if (opt.addedBy !== user!.id && h.hostId !== user!.id) {
    throw new HttpError(403, "Only the person who added this (or the host) can edit it");
  }

  const update: Partial<typeof schema.options.$inferInsert> = {};
  if (body.title !== undefined) update.title = body.title;
  if (body.description !== undefined) update.description = body.description || null;
  if (body.url !== undefined) update.url = body.url || null;
  if (body.imageUrl !== undefined) update.imageUrl = body.imageUrl || null;
  if (body.location !== undefined) update.location = body.location || null;
  if (body.date !== undefined) update.date = body.date;
  if (body.startTime !== undefined) update.startTime = body.startTime;
  if (body.endTime !== undefined) update.endTime = body.endTime;
  if (body.metadata !== undefined) {
    update.metadata = body.metadata
      ? ({ ...(opt.metadata ?? {}), ...(body.metadata as OptionMetadata) } as OptionMetadata)
      : null;
  }

  if (Object.keys(update).length > 0) {
    await db.update(schema.options).set(update).where(eq(schema.options.id, optionId));
  }
  return json({ ok: true });
});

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
