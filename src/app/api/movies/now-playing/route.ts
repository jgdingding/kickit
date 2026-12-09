import { connection } from "next/server";
import { handle, json } from "@/lib/api";
import { BAY_AREA_THEATERS, getNowPlayingMovies } from "@/lib/movies";

export const GET = handle(async () => {
  await connection();
  const res = await getNowPlayingMovies();
  return json({
    ...res,
    theaters: BAY_AREA_THEATERS,
  });
});
