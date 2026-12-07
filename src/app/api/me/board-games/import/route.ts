import { asc, eq, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { getDb, schema } from "@/db";
import { handle, HttpError, json, parseBody } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { fetchBggCollection, fetchBggGeeklist, parseBggCsv, type ParsedBggGame } from "@/lib/bgg";
import { BggImportBody } from "@/lib/validators";
import { ensureBoardGamesActivity } from "@/lib/board-games";

export const POST = handle(async (req: Request) => {
  const user = await getCurrentUser();
  if (!user) throw new HttpError(401, "Tell us your name first");
  const body = await parseBody(req, BggImportBody);

  let parsed: ParsedBggGame[];
  try {
    if (body.mode === "collection") {
      parsed = await fetchBggCollection(body.username, body.ownedOnly);
    } else if (body.mode === "geeklist") {
      parsed = await fetchBggGeeklist(body.geeklist);
    } else {
      parsed = parseBggCsv(body.csv, body.ownedOnly);
    }
  } catch (err) {
    throw new HttpError(400, (err as Error).message);
  }

  if (!parsed.length) {
    throw new HttpError(400, "No board games found in that list.");
  }

  const db = await getDb();
  const existing = await db
    .select({ title: schema.boardGames.title, bggId: schema.boardGames.bggId })
    .from(schema.boardGames)
    .where(eq(schema.boardGames.userId, user.id));
  const existingTitles = new Set(existing.filter((e) => !e.bggId).map((e) => e.title.toLowerCase()));

  const withBggId = parsed.filter((g) => g.bggId != null).slice(0, 500);
  const withoutBggId = parsed.filter((g) => g.bggId == null && !existingTitles.has(g.title.toLowerCase())).slice(0, 500);

  if (withBggId.length) {
    const excluded = (col: string) => sql.raw(`excluded.${col}`);
    for (let i = 0; i < withBggId.length; i += 100) {
      await db
        .insert(schema.boardGames)
        .values(
          withBggId.slice(i, i + 100).map((g) => ({
            id: nanoid(12),
            userId: user.id,
            bggId: g.bggId,
            title: g.title,
            year: g.year,
            minPlayers: g.minPlayers,
            maxPlayers: g.maxPlayers,
            playingTime: g.playingTime,
            rating: g.rating,
            thumbnailUrl: g.thumbnailUrl,
            url: g.url,
            source: g.source,
          })),
        )
        .onConflictDoUpdate({
          target: [schema.boardGames.userId, schema.boardGames.bggId],
          set: {
            title: excluded("title"),
            year: excluded("year"),
            minPlayers: excluded("min_players"),
            maxPlayers: excluded("max_players"),
            playingTime: excluded("playing_time"),
            rating: excluded("rating"),
            thumbnailUrl: sql`coalesce(excluded.thumbnail_url, ${schema.boardGames.thumbnailUrl})`,
            url: excluded("url"),
          },
        });
    }
  }

  if (withoutBggId.length) {
    await db.insert(schema.boardGames).values(
      withoutBggId.map((g) => ({
        id: nanoid(12),
        userId: user.id,
        bggId: null,
        title: g.title,
        year: g.year,
        minPlayers: g.minPlayers,
        maxPlayers: g.maxPlayers,
        playingTime: g.playingTime,
        rating: g.rating,
        thumbnailUrl: g.thumbnailUrl,
        url: g.url,
        source: g.source,
      })),
    );
  }

  await ensureBoardGamesActivity(user.id);

  const games = await db
    .select({
      id: schema.boardGames.id,
      bggId: schema.boardGames.bggId,
      title: schema.boardGames.title,
      year: schema.boardGames.year,
      minPlayers: schema.boardGames.minPlayers,
      maxPlayers: schema.boardGames.maxPlayers,
      playingTime: schema.boardGames.playingTime,
      rating: schema.boardGames.rating,
      thumbnailUrl: schema.boardGames.thumbnailUrl,
      url: schema.boardGames.url,
      source: schema.boardGames.source,
    })
    .from(schema.boardGames)
    .where(eq(schema.boardGames.userId, user.id))
    .orderBy(asc(schema.boardGames.title));

  return json({ imported: withBggId.length + withoutBggId.length, games });
});
