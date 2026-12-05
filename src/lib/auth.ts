import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { getDb, schema } from "@/db";

/**
 * "Soft accounts". No passwords. A random token lives in an httpOnly cookie,
 * and we store only its SHA-256 hash. Users can move to another device with
 * a personal "login link" that carries the raw token.
 */

export const COOKIE_NAME = "kk_token";
const ONE_YEAR = 60 * 60 * 24 * 365;

export type CurrentUser = { id: string; name: string };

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

export async function getCurrentUser(): Promise<CurrentUser | null> {
  const token = await getTokenFromCookie();
  if (!token) return null;
  const db = await getDb();
  const [row] = await db
    .select({ id: schema.users.id, name: schema.users.name })
    .from(schema.users)
    .where(eq(schema.users.tokenHash, hashToken(token)))
    .limit(1);
  return row ?? null;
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
  const jar = await cookies();
  jar.delete(COOKIE_NAME);
}

/** Creates a new soft account and signs this browser in. */
export async function createUser(name: string): Promise<CurrentUser> {
  const db = await getDb();
  const token = newToken();
  const user = { id: nanoid(12), name: name.trim().slice(0, 40), tokenHash: hashToken(token) };
  await db.insert(schema.users).values(user);
  await setAuthCookie(token);
  return { id: user.id, name: user.name };
}

/** Returns the current user, creating one with `name` if this browser has none. */
export async function getOrCreateUser(name?: string | null): Promise<CurrentUser | null> {
  const existing = await getCurrentUser();
  if (existing) return existing;
  if (!name || !name.trim()) return null;
  return createUser(name);
}
