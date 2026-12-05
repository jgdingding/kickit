import { z } from "zod";
import { handle, HttpError, json, parseBody } from "@/lib/api";
import { getOrCreateUser } from "@/lib/auth";
import { getHangoutOr404, joinHangout } from "@/lib/hangouts";

type Ctx = { params: Promise<{ id: string }> };

const Body = z.object({ name: z.string().trim().min(1).max(40).nullish() });

/** Join a hangout. Creates a soft account from `name` if this browser has none. */
export const POST = handle(async (req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const { name } = await parseBody(req, Body);
  await getHangoutOr404(id);
  const user = await getOrCreateUser(name);
  if (!user) throw new HttpError(400, "Please enter your name");
  await joinHangout(id, user.id);
  return json({ ok: true, user });
});
