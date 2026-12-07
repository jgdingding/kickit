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
  const lockedIds = h.lockedOptionIds.length ? h.lockedOptionIds : h.lockedOptionId ? [h.lockedOptionId] : [];
  const lockedOpts = lockedIds
    .map((oid) => state.options.find((o) => o.id === oid))
    .filter((o): o is NonNullable<typeof o> => Boolean(o));
  const titleSummary = lockedOpts.length ? lockedOpts.map((o) => o.title).join(" + ") : null;
  const locationSummary = lockedOpts.map((o) => o.location).filter(Boolean).join(" / ") || null;
  const origin = new URL(req.url).origin;
  const ics = buildICS({
    uid: `${h.id}@kickit`,
    title: titleSummary ? `${h.title}: ${titleSummary}` : h.title,
    description: lockedOpts.map((o) => o.description).filter(Boolean).join("\n\n") || h.description,
    location: locationSummary,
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
