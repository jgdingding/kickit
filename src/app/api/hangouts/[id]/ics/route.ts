import { connection } from "next/server";
import { getHangoutState } from "@/lib/hangouts";
import { buildICS } from "@/lib/calendar";
import { handle, HttpError } from "@/lib/api";

type Ctx = { params: Promise<{ id: string }> };

/** Downloadable calendar file for a locked-in plan. */
export const GET = handle(async (req: Request, ctx: Ctx) => {
  await connection();
  const { id } = await ctx.params;
  const state = await getHangoutState(id, null);
  const h = state.hangout;
  if (h.status !== "locked" || !h.lockedDate || h.lockedStartMin == null || h.lockedEndMin == null)
    throw new HttpError(404, "No plan has been locked in yet");
  const opt = state.options.find((o) => o.id === h.lockedOptionId);
  const origin = new URL(req.url).origin;
  const ics = buildICS({
    uid: `${h.id}@kickit`,
    title: opt ? `${h.title}: ${opt.title}` : h.title,
    description: opt?.description ?? h.description,
    location: opt?.location ?? null,
    date: h.lockedDate,
    startMin: h.lockedStartMin,
    endMin: h.lockedEndMin,
    url: `${origin}/h/${h.id}`,
  });
  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${h.id}.ics"`,
    },
  });
});
