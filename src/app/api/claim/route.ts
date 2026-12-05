import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb, schema } from "@/db";
import { hashToken, setAuthCookie } from "@/lib/auth";

/** Visiting a personal login link signs this browser in as that user. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const token = url.searchParams.get("t");
  if (token) {
    const db = await getDb();
    const [user] = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.tokenHash, hashToken(token)))
      .limit(1);
    if (user) {
      await setAuthCookie(token);
      return NextResponse.redirect(new URL("/me?welcome=back", url.origin));
    }
  }
  return NextResponse.redirect(new URL("/me?claim=invalid", url.origin));
}
