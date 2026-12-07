import { connection } from "next/server";
import { handle, json } from "@/lib/api";
import { searchTmdbMovies } from "@/lib/movies";

export const GET = handle(async (req: Request) => {
  await connection();
  const q = new URL(req.url).searchParams.get("q") ?? "";
  return json(await searchTmdbMovies(q));
});
