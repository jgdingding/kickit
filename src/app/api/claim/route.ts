import { NextResponse } from "next/server";
import { findUserByToken, setAuthCookie } from "@/lib/auth";

/** Visiting a personal login link signs this browser in as that user. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const token = url.searchParams.get("t");
  if (token) {
    const user = await findUserByToken(token);
    if (user) {
      await setAuthCookie(token);
      return NextResponse.redirect(new URL("/me?welcome=back", url.origin));
    }
  }
  return NextResponse.redirect(new URL("/me?claim=invalid", url.origin));
}
