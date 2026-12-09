import "server-only";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { getDb, schema } from "@/db";
import { HttpError } from "@/lib/api";
import { isGoogleEnabled, type CurrentUser } from "@/lib/auth";
import { normalizeMealType, normalizeModules } from "@/lib/modules";
import { isTmdbEnabled } from "@/lib/movies";
import { isGooglePlacesEnabled } from "@/lib/restaurants";
import type { BoardGameDTO, HangoutDTO, HangoutSummary, LibraryItemDTO, OptionDTO, UserRestaurantDTO } from "@/lib/types";

const { hangouts, participants, options, votes, users, userActivities, boardGames, userRestaurants } = schema;
const owners = alias(users, "owners");

export async function getHangoutOr404(id: string) {
  const db = await getDb();
  const [h] = await db.select().from(hangouts).where(eq(hangouts.id, id)).limit(1);
  if (!h) throw new HttpError(404, "Hangout not found");
  return h;
}

export type HangoutPreview = {
  id: string;
  title: string;
  description: string | null;
  hostName: string | null;
  startDate: string;
  endDate: string;
  modules: ReturnType<typeof normalizeModules>;
  status: "open" | "locked";
  lockedDate: string | null;
  lockedStartMin: number | null;
  lockedEndMin: number | null;
};

/** Lightweight, fault-tolerant query for link previews (iMessage/Messenger/OG cards). */
export async function getHangoutPreview(id: string): Promise<HangoutPreview | null> {
  try {
    const db = await getDb();
    const [row] = await db
      .select({
        id: hangouts.id,
        title: hangouts.title,
        description: hangouts.description,
        hostName: users.name,
        startDate: hangouts.startDate,
        endDate: hangouts.endDate,
        modules: hangouts.modules,
        status: hangouts.status,
        lockedDate: hangouts.lockedDate,
        lockedStartMin: hangouts.lockedStartMin,
        lockedEndMin: hangouts.lockedEndMin,
      })
      .from(hangouts)
      .leftJoin(users, eq(users.id, hangouts.hostId))
      .where(eq(hangouts.id, id))
      .limit(1);
    if (!row) return null;
    return {
      ...row,
      modules: normalizeModules(row.modules),
    };
  } catch {
    return null;
  }
}

export async function isParticipant(hangoutId: string, userId: string) {
  const db = await getDb();
  const [row] = await db
    .select({ userId: participants.userId })
    .from(participants)
    .where(and(eq(participants.hangoutId, hangoutId), eq(participants.userId, userId)))
    .limit(1);
  return !!row;
}

export async function requireParticipant(hangoutId: string, user: CurrentUser | null) {
  if (!user) throw new HttpError(401, "Tell us your name first");
  const h = await getHangoutOr404(hangoutId);
  if (!(await isParticipant(hangoutId, user.id))) throw new HttpError(403, "Join this hangout first");
  return h;
}

export async function joinHangout(hangoutId: string, userId: string) {
  const db = await getDb();
  await db.insert(participants).values({ hangoutId, userId }).onConflictDoNothing();
}

export async function getHangoutState(id: string, user: CurrentUser | null): Promise<HangoutDTO> {
  const db = await getDb();
  const h = await getHangoutOr404(id);

  const people = await db
    .select({
      userId: participants.userId,
      name: users.name,
      avatarUrl: users.avatarUrl,
      googleSub: users.googleSub,
      availability: participants.availability,
      respondedAt: participants.respondedAt,
      joinedAt: participants.joinedAt,
    })
    .from(participants)
    .innerJoin(users, eq(users.id, participants.userId))
    .where(eq(participants.hangoutId, id))
    .orderBy(participants.joinedAt);

  const opts = await db
    .select({ option: options, addedByName: users.name, ownerName: owners.name })
    .from(options)
    .leftJoin(users, eq(users.id, options.addedBy))
    .leftJoin(owners, eq(owners.id, options.ownerId))
    .where(eq(options.hangoutId, id))
    .orderBy(options.createdAt);

  const optionIds = opts.map((o) => o.option.id);
  const voteRows = optionIds.length
    ? await db.select().from(votes).where(inArray(votes.optionId, optionIds))
    : [];
  const votesByOption = new Map<string, { userId: string; value: number }[]>();
  for (const v of voteRows) {
    const list = votesByOption.get(v.optionId) ?? [];
    list.push({ userId: v.userId, value: v.value });
    votesByOption.set(v.optionId, list);
  }

  const optionDTOs: OptionDTO[] = opts.map(({ option: o, addedByName, ownerName }) => ({
    id: o.id,
    type: o.type,
    module: o.module ?? "activities",
    title: o.title,
    emoji: o.emoji,
    description: o.description,
    url: o.url,
    imageUrl: o.imageUrl,
    location: o.location,
    priceText: o.priceText,
    isFree: o.isFree,
    date: o.date,
    startTime: o.startTime,
    endTime: o.endTime,
    hasGear: o.hasGear,
    ownerId: o.ownerId,
    ownerName: ownerName ?? null,
    eventId: o.eventId,
    metadata: o.metadata ?? null,
    addedBy: o.addedBy,
    addedByName: addedByName ?? null,
    votes: votesByOption.get(o.id) ?? [],
  }));

  const isPart = !!user && people.some((p) => p.userId === user.id);

  // Pool everyone's saved activities, board games & Beli restaurants so friends can pick from the group's stuff.
  const groupLibrary: HangoutDTO["groupLibrary"] = [];
  const groupBoardGames: HangoutDTO["groupBoardGames"] = [];
  const groupRestaurants: HangoutDTO["groupRestaurants"] = [];
  if (isPart && people.length) {
    const ids = people.map((p) => p.userId);
    const [libs, games, rests] = await Promise.all([
      db.select().from(userActivities).where(inArray(userActivities.userId, ids)).orderBy(userActivities.createdAt),
      db.select().from(boardGames).where(inArray(boardGames.userId, ids)).orderBy(asc(boardGames.title)),
      db
        .select()
        .from(userRestaurants)
        .where(inArray(userRestaurants.userId, ids))
        .orderBy(desc(userRestaurants.rating), asc(userRestaurants.name)),
    ]);
    for (const p of people) {
      const items: LibraryItemDTO[] = libs
        .filter((l) => l.userId === p.userId)
        .map((l) => ({ id: l.id, title: l.title, emoji: l.emoji, category: l.category, kind: l.kind, notes: l.notes }));
      if (items.length) groupLibrary.push({ userId: p.userId, name: p.name, items });

      const userGames: BoardGameDTO[] = games
        .filter((g) => g.userId === p.userId)
        .map((g) => ({
          id: g.id,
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
        }));
      if (userGames.length) groupBoardGames.push({ userId: p.userId, name: p.name, games: userGames });

      const userRests: UserRestaurantDTO[] = rests
        .filter((r) => r.userId === p.userId)
        .map((r) => ({
          id: r.id,
          name: r.name,
          cuisine: r.cuisine,
          neighborhood: r.neighborhood,
          city: r.city,
          address: r.address,
          priceTier: r.priceTier,
          rating: r.rating,
          listType: r.listType,
          notes: r.notes,
          url: r.url,
          placeId: r.placeId,
          lat: r.lat,
          lng: r.lng,
          source: r.source,
        }));
      if (userRests.length) groupRestaurants.push({ userId: p.userId, name: p.name, restaurants: userRests });
    }
  }

  const lockedIds = h.lockedOptionIds?.length
    ? h.lockedOptionIds
    : h.lockedOptionId
      ? [h.lockedOptionId]
      : [];

  return {
    hangout: {
      id: h.id,
      title: h.title,
      description: h.description,
      hostId: h.hostId,
      startDate: h.startDate,
      endDate: h.endDate,
      dayStartMin: h.dayStartMin,
      dayEndMin: h.dayEndMin,
      minDurationMin: h.minDurationMin,
      status: h.status,
      modules: normalizeModules(h.modules),
      preferredTheaters: h.preferredTheaters ?? [],
      mealType: normalizeMealType(h.mealType),
      lockedOptionId: h.lockedOptionId ?? lockedIds[0] ?? null,
      lockedOptionIds: lockedIds,
      lockedDate: h.lockedDate,
      lockedStartMin: h.lockedStartMin,
      lockedEndMin: h.lockedEndMin,
    },
    participants: people.map((p) => ({
      userId: p.userId,
      name: p.name,
      avatarUrl: p.avatarUrl ?? null,
      availability: p.availability ?? [],
      respondedAt: p.respondedAt ? p.respondedAt.toISOString() : null,
      isHost: p.userId === h.hostId,
      isGuest: !p.googleSub,
    })),
    options: optionDTOs,
    groupLibrary,
    groupBoardGames,
    groupRestaurants,
    googleEnabled: isGoogleEnabled(),
    features: {
      tmdbEnabled: isTmdbEnabled(),
      googlePlacesEnabled: isGooglePlacesEnabled(),
    },
    me: user
      ? { id: user.id, name: user.name, avatarUrl: user.avatarUrl, isParticipant: isPart, isHost: user.id === h.hostId }
      : null,
  };
}

export async function listMyHangouts(userId: string): Promise<HangoutSummary[]> {
  const db = await getDb();
  const rows = await db
    .select({
      id: hangouts.id,
      title: hangouts.title,
      startDate: hangouts.startDate,
      endDate: hangouts.endDate,
      lockedDate: hangouts.lockedDate,
      status: hangouts.status,
      modules: hangouts.modules,
      hostId: hangouts.hostId,
      participantCount: sql<number>`(select count(*)::int from ${participants} p where p.hangout_id = ${hangouts.id})`,
      respondedCount: sql<number>`(select count(*)::int from ${participants} p where p.hangout_id = ${hangouts.id} and jsonb_array_length(p.availability) > 0)`,
    })
    .from(participants)
    .innerJoin(hangouts, eq(hangouts.id, participants.hangoutId))
    .where(eq(participants.userId, userId))
    .orderBy(sql`${hangouts.startDate} desc`);

  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    startDate: r.startDate,
    endDate: r.endDate,
    lockedDate: r.lockedDate ?? null,
    status: r.status,
    modules: normalizeModules(r.modules),
    isHost: r.hostId === userId,
    participantCount: Number(r.participantCount),
    respondedCount: Number(r.respondedCount),
  }));
}
