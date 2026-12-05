import { connection } from "next/server";
import { handle, json } from "@/lib/api";
import { listNeighborhoods, queryEvents } from "@/lib/events";

export const GET = handle(async (req: Request) => {
  await connection();
  const sp = new URL(req.url).searchParams;
  const num = (k: string) => (sp.get(k) ? Number(sp.get(k)) : undefined);
  const list = await queryEvents({
    from: sp.get("from") ?? undefined,
    to: sp.get("to") ?? undefined,
    free: sp.get("free") === "1",
    maxPrice: num("maxPrice"),
    category: sp.get("category") ?? undefined,
    area: sp.get("area") ?? undefined,
    neighborhood: sp.get("neighborhood") ?? undefined,
    q: sp.get("q")?.trim() || undefined,
    limit: num("limit"),
  });
  const neighborhoods = sp.get("facets") === "1" ? await listNeighborhoods() : undefined;
  return json({ events: list, neighborhoods });
});
