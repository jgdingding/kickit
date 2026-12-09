import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { handle, HttpError, json, parseBody } from "@/lib/api";
import { createSessionForUser, getOrCreateUser } from "@/lib/auth";
import { getHangoutOr404, isParticipant, joinHangout } from "@/lib/hangouts";
import { namesMatchForReclaim } from "@/lib/reclaim";

type Ctx = { params: Promise<{ id: string }> };

const Body = z.object({
  name: z.string().trim().min(1).max(40).nullish(),
  /** Reclaim an existing unlinked guest participant in this hangout (never allowed for Google accounts). */
  claimUserId: z.string().trim().min(1).max(32).nullish(),
  /** Name typed by the user; must closely match the target guest's name. */
  claimName: z.string().trim().min(1).max(40).nullish(),
});

/** Join a hangout, or reclaim an existing guest participant in this hangout on a new browser/device. */
export const POST = handle(async (req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const { name, claimUserId, claimName } = await parseBody(req, Body);
  await getHangoutOr404(id);

  if (claimUserId) {
    if (!claimName) {
      throw new HttpError(400, "Type your name to restore your session");
    }
    if (!(await isParticipant(id, claimUserId))) {
      throw new HttpError(404, "That participant isn't in this hangout");
    }
    const db = await getDb();
    const [target] = await db
      .select({
        id: schema.users.id,
        name: schema.users.name,
        email: schema.users.email,
        avatarUrl: schema.users.avatarUrl,
        googleSub: schema.users.googleSub,
      })
      .from(schema.users)
      .where(eq(schema.users.id, claimUserId))
      .limit(1);
    if (!target) throw new HttpError(404, "Participant not found");
    if (target.googleSub) {
      throw new HttpError(403, "That account is linked to Google. Click Continue with Google to sign in.");
    }
    if (!namesMatchForReclaim(claimName, target.name)) {
      throw new HttpError(403, "Name doesn't match that guest participant");
    }
    await createSessionForUser(target.id);
    return json({
      ok: true,
      reclaimed: true,
      user: {
        id: target.id,
        name: target.name,
        email: target.email,
        avatarUrl: target.avatarUrl,
        hasGoogle: false,
      },
    });
  }

  const user = await getOrCreateUser(name);
  if (!user) throw new HttpError(400, "Please enter your name");
  await joinHangout(id, user.id);
  return json({ ok: true, user });
});
