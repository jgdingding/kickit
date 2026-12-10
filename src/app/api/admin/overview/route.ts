import { desc, ne } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireAdmin, type AdminHangoutRow, type AdminOverviewDTO, type AdminUserRow } from "@/lib/admin";
import { handle, json } from "@/lib/api";
import { normalizeModules } from "@/lib/modules";
import { getGooglePlacesMonthlyLimit } from "@/lib/restaurants";

const DAY_MS = 24 * 60 * 60 * 1000;

export const GET = handle(async () => {
  const admin = await requireAdmin();
  const db = await getDb();

  const [
    usersRows,
    hangoutsRows,
    participantsRows,
    optionsRows,
    votesRows,
    activitiesRows,
    restaurantsRows,
    boardGamesRows,
    apiUsageRows,
    apiCacheRows,
  ] = await Promise.all([
    db
      .select({
        id: schema.users.id,
        name: schema.users.name,
        email: schema.users.email,
        googleSub: schema.users.googleSub,
        avatarUrl: schema.users.avatarUrl,
        createdAt: schema.users.createdAt,
      })
      .from(schema.users)
      .orderBy(desc(schema.users.createdAt)),
    db
      .select({
        id: schema.hangouts.id,
        title: schema.hangouts.title,
        hostId: schema.hangouts.hostId,
        startDate: schema.hangouts.startDate,
        endDate: schema.hangouts.endDate,
        lockedDate: schema.hangouts.lockedDate,
        status: schema.hangouts.status,
        modules: schema.hangouts.modules,
        createdAt: schema.hangouts.createdAt,
      })
      .from(schema.hangouts)
      .orderBy(desc(schema.hangouts.createdAt)),
    db
      .select({
        hangoutId: schema.participants.hangoutId,
        userId: schema.participants.userId,
        respondedAt: schema.participants.respondedAt,
        joinedAt: schema.participants.joinedAt,
      })
      .from(schema.participants),
    db
      .select({
        hangoutId: schema.options.hangoutId,
        addedBy: schema.options.addedBy,
        createdAt: schema.options.createdAt,
      })
      .from(schema.options),
    db
      .select({
        userId: schema.votes.userId,
      })
      .from(schema.votes),
    db
      .select({
        userId: schema.userActivities.userId,
        createdAt: schema.userActivities.createdAt,
      })
      .from(schema.userActivities),
    db
      .select({
        userId: schema.userRestaurants.userId,
        createdAt: schema.userRestaurants.createdAt,
      })
      .from(schema.userRestaurants),
    db
      .select({
        userId: schema.boardGames.userId,
        createdAt: schema.boardGames.createdAt,
      })
      .from(schema.boardGames),
    db
      .select({
        provider: schema.apiUsage.provider,
        month: schema.apiUsage.month,
        calls: schema.apiUsage.calls,
      })
      .from(schema.apiUsage)
      .where(ne(schema.apiUsage.provider, "serpapi"))
      .orderBy(desc(schema.apiUsage.month)),
    db
      .select({
        expiresAt: schema.apiCache.expiresAt,
      })
      .from(schema.apiCache),
  ]);

  const now = new Date();
  const nowMs = now.getTime();

  const hostedCount = new Map<string, number>();
  const joinedCount = new Map<string, number>();
  const votesCount = new Map<string, number>();
  const libraryCount = new Map<string, number>();
  const lastActiveMs = new Map<string, number>();
  const userNames = new Map<string, string>();

  const bump = (map: Map<string, number>, key: string) => {
    map.set(key, (map.get(key) ?? 0) + 1);
  };
  const touch = (userId: string, dt: Date | null | undefined) => {
    if (!dt) return;
    const ms = dt.getTime();
    if (!Number.isFinite(ms)) return;
    if (ms > (lastActiveMs.get(userId) ?? 0)) lastActiveMs.set(userId, ms);
  };

  for (const u of usersRows) {
    userNames.set(u.id, u.name);
    touch(u.id, u.createdAt);
  }

  const participantsPerHangout = new Map<string, number>();
  for (const p of participantsRows) {
    bump(joinedCount, p.userId);
    bump(participantsPerHangout, p.hangoutId);
    touch(p.userId, p.joinedAt);
    touch(p.userId, p.respondedAt);
  }

  const optionsPerHangout = new Map<string, number>();
  for (const o of optionsRows) {
    bump(optionsPerHangout, o.hangoutId);
    if (o.addedBy) touch(o.addedBy, o.createdAt);
  }

  for (const h of hangoutsRows) {
    bump(hostedCount, h.hostId);
    touch(h.hostId, h.createdAt);
  }

  for (const v of votesRows) {
    bump(votesCount, v.userId);
  }

  for (const a of activitiesRows) {
    bump(libraryCount, a.userId);
    touch(a.userId, a.createdAt);
  }
  for (const r of restaurantsRows) {
    bump(libraryCount, r.userId);
    touch(r.userId, r.createdAt);
  }
  for (const g of boardGamesRows) {
    bump(libraryCount, g.userId);
    touch(g.userId, g.createdAt);
  }

  const users: AdminUserRow[] = usersRows.map((u) => {
    const hosted = hostedCount.get(u.id) ?? 0;
    const joined = joinedCount.get(u.id) ?? 0;
    const votes = votesCount.get(u.id) ?? 0;
    const library = libraryCount.get(u.id) ?? 0;
    const lastMs = lastActiveMs.get(u.id) ?? u.createdAt.getTime();
    return {
      id: u.id,
      name: u.name,
      email: u.email,
      avatarUrl: u.avatarUrl,
      isGuest: !u.googleSub,
      createdAt: u.createdAt.toISOString(),
      lastActiveAt: new Date(lastMs).toISOString(),
      hostedCount: hosted,
      joinedCount: joined,
      votesCount: votes,
      libraryCount: library,
      totalActivity: hosted + joined + votes + library,
    };
  });

  const hangouts: AdminHangoutRow[] = hangoutsRows.map((h) => ({
    id: h.id,
    title: h.title,
    hostId: h.hostId,
    hostName: userNames.get(h.hostId) ?? "Unknown",
    startDate: h.startDate,
    endDate: h.endDate,
    lockedDate: h.lockedDate,
    status: h.status,
    modules: normalizeModules(h.modules),
    participantCount: participantsPerHangout.get(h.id) ?? 0,
    optionCount: optionsPerHangout.get(h.id) ?? 0,
    createdAt: h.createdAt.toISOString(),
  }));

  let guestUsers = 0;
  let zeroActivityUsers = 0;
  let inactive30dUsers = 0;
  for (const u of users) {
    if (u.isGuest) guestUsers += 1;
    if (u.totalActivity === 0) zeroActivityUsers += 1;
    if (nowMs - new Date(u.lastActiveAt).getTime() >= 30 * DAY_MS) inactive30dUsers += 1;
  }

  let openHangouts = 0;
  for (const h of hangouts) {
    if (h.status === "open") openHangouts += 1;
  }

  let activeCacheEntries = 0;
  for (const c of apiCacheRows) {
    if (c.expiresAt.getTime() > nowMs) activeCacheEntries += 1;
  }

  return json<AdminOverviewDTO>({
    meId: admin.id,
    generatedAt: now.toISOString(),
    stats: {
      totalUsers: users.length,
      guestUsers,
      googleUsers: users.length - guestUsers,
      zeroActivityUsers,
      inactive30dUsers,
      totalHangouts: hangouts.length,
      openHangouts,
      lockedHangouts: hangouts.length - openHangouts,
      cacheEntries: apiCacheRows.length,
      activeCacheEntries,
    },
    users,
    hangouts,
    apiUsage: apiUsageRows,
    googlePlacesLimit: getGooglePlacesMonthlyLimit(),
  });
});
