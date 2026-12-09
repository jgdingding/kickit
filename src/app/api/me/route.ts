import { asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { isAdminUser } from "@/lib/admin";
import { handle, HttpError, json, parseBody } from "@/lib/api";
import { clearAuthCookie, createUser, getCurrentUser, isGoogleEnabled } from "@/lib/auth";
import { isBggApiEnabled } from "@/lib/bgg";
import type { MeDTO } from "@/lib/types";

export const GET = handle(async () => {
  const googleEnabled = isGoogleEnabled();
  const bggApiEnabled = isBggApiEnabled();
  const user = await getCurrentUser();
  if (!user) return json<MeDTO>({ user: null, library: [], boardGames: [], restaurants: [], googleEnabled, bggApiEnabled, isAdmin: false });
  const isAdmin = isAdminUser(user);
  const db = await getDb();
  const [library, boardGames, restaurants] = await Promise.all([
    db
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
      .orderBy(schema.userActivities.createdAt),
    db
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
      .orderBy(asc(schema.boardGames.title)),
    db
      .select({
        id: schema.userRestaurants.id,
        name: schema.userRestaurants.name,
        cuisine: schema.userRestaurants.cuisine,
        neighborhood: schema.userRestaurants.neighborhood,
        city: schema.userRestaurants.city,
        address: schema.userRestaurants.address,
        priceTier: schema.userRestaurants.priceTier,
        rating: schema.userRestaurants.rating,
        listType: schema.userRestaurants.listType,
        notes: schema.userRestaurants.notes,
        url: schema.userRestaurants.url,
        placeId: schema.userRestaurants.placeId,
        lat: schema.userRestaurants.lat,
        lng: schema.userRestaurants.lng,
        source: schema.userRestaurants.source,
      })
      .from(schema.userRestaurants)
      .where(eq(schema.userRestaurants.userId, user.id))
      .orderBy(desc(schema.userRestaurants.rating), asc(schema.userRestaurants.name)),
  ]);
  return json<MeDTO>({ user, library, boardGames, restaurants, googleEnabled, bggApiEnabled, isAdmin });
});

const NameBody = z.object({ name: z.string().trim().min(1).max(40) });

const AvatarValue = z
  .string()
  .trim()
  .max(85_000, "Image is too large")
  .refine(
    (s) => /^https?:\/\//i.test(s) || /^data:image\/(?:jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(s),
    "Use an image file or https:// image URL",
  );

const ProfilePatchBody = z.object({
  name: z.string().trim().min(1).max(40).optional(),
  avatarUrl: AvatarValue.nullable().optional(),
});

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

/** Update profile fields (name and/or custom avatar picture; pass avatarUrl: null to clear). */
export const PATCH = handle(async (req: Request) => {
  const user = await getCurrentUser();
  if (!user) throw new HttpError(401, "Not signed in");
  const body = await parseBody(req, ProfilePatchBody);
  const update: Partial<typeof schema.users.$inferInsert> = {};
  if (body.name !== undefined) update.name = body.name;
  if (body.avatarUrl !== undefined) {
    update.avatarUrl = body.avatarUrl;
    update.avatarCustom = true;
  }
  if (Object.keys(update).length) {
    const db = await getDb();
    await db.update(schema.users).set(update).where(eq(schema.users.id, user.id));
  }
  return json({
    user: {
      ...user,
      name: body.name ?? user.name,
      avatarUrl: body.avatarUrl !== undefined ? body.avatarUrl : user.avatarUrl,
    },
  });
});

/** "Sign out" on this device. */
export const DELETE = handle(async () => {
  await clearAuthCookie();
  return json({ ok: true });
});
