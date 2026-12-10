import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireAdmin } from "@/lib/admin";
import { handle, HttpError, json } from "@/lib/api";
import { hashToken, newToken } from "@/lib/auth";

type Ctx = { params: Promise<{ userId: string }> };

/**
 * Generates a one-click login link (/api/claim?t=...) for any user so an admin
 * can help a friend recover access to their Kickit profile without touching
 * any of their existing sessions.
 */
export const POST = handle(async (req: Request, ctx: Ctx) => {
  await requireAdmin();
  const { userId } = await ctx.params;
  const db = await getDb();

  const [target] = await db
    .select({ id: schema.users.id, name: schema.users.name })
    .from(schema.users)
    .where(eq(schema.users.id, userId))
    .limit(1);

  if (!target) throw new HttpError(404, "User not found");

  const token = newToken();
  await db.insert(schema.sessions).values({
    tokenHash: hashToken(token),
    userId: target.id,
  });

  const origin = new URL(req.url).origin;
  return json({
    url: `${origin}/api/claim?t=${encodeURIComponent(token)}`,
    userName: target.name,
  });
});
