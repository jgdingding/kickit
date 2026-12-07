import { and, asc, eq, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { getDb, schema } from "@/db";
import { handle, HttpError, json, parseBody } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { ensureBoardGamesActivity } from "@/lib/board-games";
import { BoardGameBody } from "@/lib/validators";

export const GET = handle(async () => {
  const user = await getCurrentUser();
  if (!user) return json({ games: [] });
  const db = await getDb();
  const games = await db
    .select()
    .from(schema.boardGames)
    .where(eq(schema.boardGames.userId, user.id))
    .orderBy(asc(schema.boardGames.title));
  return json({ games });
});

export const POST = handle(async (req: Request) => {
  const user = await getCurrentUser();
  if (!user) throw new HttpError(401, "Tell us your name first");
  const body = await parseBody(req, BoardGameBody);
  const db = await getDb();
  const row = {
    id: nanoid(12),
    userId: user.id,
    bggId: null,
    title: body.title,
    year: body.year ?? null,
    minPlayers: body.minPlayers ?? null,
    maxPlayers: body.maxPlayers ?? null,
    playingTime: body.playingTime ?? null,
    rating: null,
    thumbnailUrl: null,
    url: body.url || null,
    source: "manual" as const,
  };
  await db.insert(schema.boardGames).values(row);
  await ensureBoardGamesActivity(user.id);
  return json({ game: row }, { status: 201 });
});

/** Clear all board games from the user's shelf. */
export const DELETE = handle(async () => {
  const user = await getCurrentUser();
  if (!user) throw new HttpError(401, "Not signed in");
  const db = await getDb();
  await db.delete(schema.boardGames).where(and(eq(schema.boardGames.userId, user.id), sql`true`));
  return json({ ok: true });
});
