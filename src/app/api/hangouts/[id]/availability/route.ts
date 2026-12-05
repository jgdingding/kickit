import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { handle, json, parseBody } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { requireParticipant } from "@/lib/hangouts";
import { dateRange, slotKey, slotMinutes } from "@/lib/time";

type Ctx = { params: Promise<{ id: string }> };

const Body = z.object({ slots: z.array(z.string().max(16)).max(2000) });

export const PUT = handle(async (req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const user = await getCurrentUser();
  const h = await requireParticipant(id, user);
  const { slots } = await parseBody(req, Body);

  // Keep only slots that exist in this hangout's grid.
  const valid = new Set<string>();
  for (const d of dateRange(h.startDate, h.endDate))
    for (const m of slotMinutes(h.dayStartMin, h.dayEndMin)) valid.add(slotKey(d, m));
  const clean = [...new Set(slots)].filter((s) => valid.has(s)).sort();

  const db = await getDb();
  await db
    .update(schema.participants)
    // Clearing everything means "hasn't responded" again.
    .set({ availability: clean, respondedAt: clean.length ? new Date() : null })
    .where(and(eq(schema.participants.hangoutId, id), eq(schema.participants.userId, user!.id)));
  return json({ ok: true, count: clean.length });
});
