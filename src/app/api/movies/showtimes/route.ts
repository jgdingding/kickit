import { connection } from "next/server";
import { handle, HttpError, json } from "@/lib/api";
import { getShowtimes } from "@/lib/movies";
import { todayLA } from "@/lib/time";

export const GET = handle(async (req: Request) => {
  await connection();
  const sp = new URL(req.url).searchParams;
  const theater = sp.get("theater") ?? undefined;
  const movie = sp.get("movie") ?? undefined;
  const date = sp.get("date") || todayLA();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new HttpError(400, "Invalid date (expected YYYY-MM-DD)");
  }
  return json(await getShowtimes({ theater, movie, date }));
});
