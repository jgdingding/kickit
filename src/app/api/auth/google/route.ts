import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { isGoogleEnabled } from "@/lib/auth";

export const OAUTH_COOKIE = "kk_oauth";

function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/me";
  return raw;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  if (!isGoogleEnabled()) {
    return NextResponse.redirect(new URL("/me?oauth=unconfigured", url.origin));
  }

  const next = safeNext(url.searchParams.get("next"));
  const join = url.searchParams.get("join")?.slice(0, 32) || null;
  const state = randomBytes(24).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");

  const jar = await cookies();
  jar.set(OAUTH_COOKIE, JSON.stringify({ state, verifier, next, join }), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });

  const redirectUri = `${url.origin}/api/auth/google/callback`;
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  });

  return NextResponse.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
}
