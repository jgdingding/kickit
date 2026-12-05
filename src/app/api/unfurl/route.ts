import { z } from "zod";
import { handle, HttpError, json, parseBody } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { isSafePublicUrl, unfurl } from "@/lib/unfurl";

const Body = z.object({ url: z.string().trim().url().max(1000) });

export const POST = handle(async (req: Request) => {
  const user = await getCurrentUser();
  if (!user) throw new HttpError(401, "Tell us your name first");
  const { url } = await parseBody(req, Body);
  if (!isSafePublicUrl(url)) throw new HttpError(400, "That link can't be fetched");
  try {
    return json(await unfurl(url));
  } catch {
    // Many sites (Instagram especially) block bots. Let the user fill in details.
    return json({ url, title: null, error: "Couldn't read that page; fill in the details below." });
  }
});
