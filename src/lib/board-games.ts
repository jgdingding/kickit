import "server-only";
import { eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { getDb, schema } from "@/db";

/** Ensures the user has a "Board games" item in their "Gear I own" library. */
export async function ensureBoardGamesActivity(userId: string) {
  const db = await getDb();
  const existing = await db
    .select({ id: schema.userActivities.id, title: schema.userActivities.title })
    .from(schema.userActivities)
    .where(eq(schema.userActivities.userId, userId));
  if (!existing.some((a) => /board\s*game/i.test(a.title))) {
    await db.insert(schema.userActivities).values({
      id: nanoid(12),
      userId,
      title: "Board games",
      emoji: "🎲",
      category: "games",
      kind: "own",
    });
  }
}
