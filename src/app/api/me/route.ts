import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { handle, json, parseBody } from "@/lib/api";
import { clearAuthCookie, createUser, getCurrentUser } from "@/lib/auth";
import type { MeDTO } from "@/lib/types";

export const GET = handle(async () => {
  const user = await getCurrentUser();
  if (!user) return json<MeDTO>({ user: null, library: [] });
  const db = await getDb();
  const library = await db
    .select({
      id: schema.userActivities.id,
      title: schema.userActivities.title,
      emoji: schema.userActivities.emoji,
      category: schema.userActivities.category,
      kind: schema.userActivities.kind,
      notes: schema.userActivities.notes,
    })
    .from(schema.userActivities)
    .where(eq(schema.userActivities.userId, user.id))
    .orderBy(schema.userActivities.createdAt);
  return json<MeDTO>({ user, library });
});

const NameBody = z.object({ name: z.string().trim().min(1).max(40) });

/** Create a soft account, or rename the current one. */
export const POST = handle(async (req: Request) => {
  const { name } = await parseBody(req, NameBody);
  const user = await getCurrentUser();
  if (!user) {
    const created = await createUser(name);
    return json({ user: created }, { status: 201 });
  }
  const db = await getDb();
  await db.update(schema.users).set({ name }).where(eq(schema.users.id, user.id));
  return json({ user: { ...user, name } });
});

/** "Sign out" on this device. The account still exists, reachable via its login link. */
export const DELETE = handle(async () => {
  await clearAuthCookie();
  return json({ ok: true });
});
