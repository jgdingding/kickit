import { connection } from "next/server";
import { handle, json } from "@/lib/api";
import { getMonthlyUsage } from "@/lib/api-cache";
import { BAY_AREA_THEATERS, getNowPlayingMovies, getSerpApiMonthlyLimit, isSerpApiEnabled } from "@/lib/movies";

export const GET = handle(async () => {
  await connection();
  const [res, serpUsage] = await Promise.all([getNowPlayingMovies(), getMonthlyUsage("serpapi")]);
  return json({
    ...res,
    serpApiEnabled: isSerpApiEnabled(),
    serpApiUsage: { used: serpUsage.calls, limit: getSerpApiMonthlyLimit() },
    theaters: BAY_AREA_THEATERS,
  });
});
