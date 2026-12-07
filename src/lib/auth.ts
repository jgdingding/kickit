import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { getDb, schema } from "@/db";

/**
 * Accounts: passwordless guests ("soft accounts") + optional Google OAuth.
 * A random token lives in an httpOnly cookie; we store only its SHA-256 hash.
 * Legacy guest tokens live in `users.token_hash`; multi-device logins (Google)
 * add rows to `sessions`.
 */

export const COOKIE_NAME = "kk_token";
const ONE_YEAR = 60 * 60 * 24 * 365;

export type CurrentUser = {
  id: string;
  name: string;
  email: string | null;
  avatarUrl: string | null;
  hasGoogle: boolean;
};

export function isGoogleEnabled() {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function newToken() {
  return randomBytes(24).toString("base64url");
}

export async function getTokenFromCookie(): Promise<string | null> {
  const jar = await cookies();
  return jar.get(COOKIE_NAME)?.value ?? null;
}

const userSelect = {
  id: schema.users.id,
  name: schema.users.name,
  email: schema.users.email,
  avatarUrl: schema.users.avatarUrl,
  googleSub: schema.users.googleSub,
};

function toCurrentUser(row: {
  id: string;
  name: string;
  email: string | null;
  avatarUrl: string | null;
  googleSub: string | null;
}): CurrentUser {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    avatarUrl: row.avatarUrl,
    hasGoogle: Boolean(row.googleSub),
  };
}

export async function findUserByToken(token: string): Promise<CurrentUser | null> {
  const db = await getDb();
  const hashed = hashToken(token);
  const [fromSession] = await db
    .select(userSelect)
    .from(schema.sessions)
    .innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
    .where(eq(schema.sessions.tokenHash, hashed))
    .limit(1);
  if (fromSession) return toCurrentUser(fromSession);

  const [fromUser] = await db
    .select(userSelect)
    .from(schema.users)
    .where(eq(schema.users.tokenHash, hashed))
    .limit(1);
  return fromUser ? toCurrentUser(fromUser) : null;
}

export async function getCurrentUser(): Promise<CurrentUser | null> {
  const token = await getTokenFromCookie();
  if (!token) return null;
  return findUserByToken(token);
}

export async function setAuthCookie(token: string) {
  const jar = await cookies();
  jar.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: ONE_YEAR,
  });
}

export async function clearAuthCookie() {
  const token = await getTokenFromCookie();
  if (token) {
    const db = await getDb();
    await db.delete(schema.sessions).where(eq(schema.sessions.tokenHash, hashToken(token)));
  }
  const jar = await cookies();
  jar.delete(COOKIE_NAME);
}

/** Issues a new device session token for an existing user and sets the cookie. */
export async function createSessionForUser(userId: string): Promise<string> {
  const db = await getDb();
  const token = newToken();
  await db.insert(schema.sessions).values({ tokenHash: hashToken(token), userId });
  await setAuthCookie(token);
  return token;
}

/** Creates a new soft account and signs this browser in. */
export async function createUser(
  name: string,
  extra?: { googleSub?: string; email?: string | null; avatarUrl?: string | null },
): Promise<CurrentUser> {
  const db = await getDb();
  const token = newToken();
  const row = {
    id: nanoid(12),
    name: name.trim().slice(0, 40) || "Friend",
    tokenHash: hashToken(token),
    googleSub: extra?.googleSub ?? null,
    email: extra?.email ?? null,
    avatarUrl: extra?.avatarUrl ?? null,
  };
  await db.insert(schema.users).values(row);
  await db.insert(schema.sessions).values({ tokenHash: row.tokenHash, userId: row.id });
  await setAuthCookie(token);
  return toCurrentUser(row);
}

/** Returns the current user, creating one with `name` if this browser has none. */
export async function getOrCreateUser(name?: string | null): Promise<CurrentUser | null> {
  const existing = await getCurrentUser();
  if (existing) return existing;
  if (!name || !name.trim()) return null;
  return createUser(name);
}
