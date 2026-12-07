import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getDb, schema } from "@/db";
import { createSessionForUser, createUser, getCurrentUser, isGoogleEnabled } from "@/lib/auth";
import { joinHangout } from "@/lib/hangouts";
import { OAUTH_COOKIE } from "../route";

type OAuthState = { state: string; verifier: string; next: string; join: string | null };

type GoogleUserInfo = {
  sub?: string;
  email?: string;
  name?: string;
  given_name?: string;
  picture?: string;
};

function withParam(origin: string, path: string, key: string, value: string) {
  const dest = new URL(path, origin);
  dest.searchParams.set(key, value);
  return dest;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const jar = await cookies();
  const raw = jar.get(OAUTH_COOKIE)?.value;
  jar.delete(OAUTH_COOKIE);

  if (!isGoogleEnabled() || !raw) {
    return NextResponse.redirect(new URL("/me?oauth=failed", url.origin));
  }

  let saved: OAuthState;
  try {
    saved = JSON.parse(raw) as OAuthState;
  } catch {
    return NextResponse.redirect(new URL("/me?oauth=failed", url.origin));
  }

  const next = saved.next?.startsWith("/") && !saved.next.startsWith("//") ? saved.next : "/me";

  // User clicked cancel in Google consent screen.
  if (url.searchParams.get("error")) {
    return NextResponse.redirect(new URL(next, url.origin));
  }

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state || state !== saved.state) {
    return NextResponse.redirect(withParam(url.origin, next, "oauth", "failed"));
  }

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID!,
        client_secret: process.env.GOOGLE_CLIENT_SECRET!,
        redirect_uri: `${url.origin}/api/auth/google/callback`,
        grant_type: "authorization_code",
        code_verifier: saved.verifier,
      }),
      cache: "no-store",
    });
    if (!tokenRes.ok) {
      console.error("Google token exchange failed:", await tokenRes.text());
      return NextResponse.redirect(withParam(url.origin, next, "oauth", "failed"));
    }
    const tokens = (await tokenRes.json()) as { access_token?: string };
    if (!tokens.access_token) {
      return NextResponse.redirect(withParam(url.origin, next, "oauth", "failed"));
    }

    const infoRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
      cache: "no-store",
    });
    if (!infoRes.ok) {
      return NextResponse.redirect(withParam(url.origin, next, "oauth", "failed"));
    }
    const info = (await infoRes.json()) as GoogleUserInfo;
    if (!info.sub) {
      return NextResponse.redirect(withParam(url.origin, next, "oauth", "failed"));
    }

    const db = await getDb();
    const [existingGoogle] = await db
      .select({ id: schema.users.id, avatarCustom: schema.users.avatarCustom })
      .from(schema.users)
      .where(eq(schema.users.googleSub, info.sub))
      .limit(1);

    let userId: string;
    let status = "signed_in";

    if (existingGoogle) {
      userId = existingGoogle.id;
      const update: Partial<typeof schema.users.$inferInsert> = { email: info.email ?? null };
      if (!existingGoogle.avatarCustom) update.avatarUrl = info.picture ?? null;
      await db.update(schema.users).set(update).where(eq(schema.users.id, userId));
      await createSessionForUser(userId);
    } else {
      // Link & upgrade: if this browser already has a guest profile, attach Google to it.
      const guest = await getCurrentUser();
      if (guest && !guest.hasGoogle) {
        userId = guest.id;
        const [guestRow] = await db
          .select({ avatarCustom: schema.users.avatarCustom })
          .from(schema.users)
          .where(eq(schema.users.id, userId))
          .limit(1);
        const update: Partial<typeof schema.users.$inferInsert> = {
          googleSub: info.sub,
          email: info.email ?? null,
        };
        if (!guestRow?.avatarCustom) update.avatarUrl = info.picture ?? null;
        await db.update(schema.users).set(update).where(eq(schema.users.id, userId));
        status = "linked";
      } else {
        const displayName = (info.given_name || info.name || info.email?.split("@")[0] || "Friend").trim().slice(0, 40);
        const created = await createUser(displayName, {
          googleSub: info.sub,
          email: info.email ?? null,
          avatarUrl: info.picture ?? null,
        });
        userId = created.id;
      }
    }

    if (saved.join) {
      const [h] = await db
        .select({ id: schema.hangouts.id })
        .from(schema.hangouts)
        .where(eq(schema.hangouts.id, saved.join))
        .limit(1);
      if (h) await joinHangout(h.id, userId);
    }

    return NextResponse.redirect(withParam(url.origin, next, "oauth", status));
  } catch (err) {
    console.error("Google OAuth callback error:", err);
    return NextResponse.redirect(withParam(url.origin, next, "oauth", "failed"));
  }
}
