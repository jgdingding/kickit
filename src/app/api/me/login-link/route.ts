import { handle, HttpError, json } from "@/lib/api";
import { getCurrentUser, getTokenFromCookie } from "@/lib/auth";

/** Returns a personal link that signs another device into this soft account. */
export const GET = handle(async (req: Request) => {
  const user = await getCurrentUser();
  const token = await getTokenFromCookie();
  if (!user || !token) throw new HttpError(401, "Not signed in");
  const origin = new URL(req.url).origin;
  return json({ url: `${origin}/api/claim?t=${encodeURIComponent(token)}` });
});
