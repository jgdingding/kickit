import { desc, eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { getDb, schema } from "@/db";
import { handle, HttpError, json, parseBody } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { parseRestaurantCsv } from "@/lib/restaurants-shared";
import type { UserRestaurantDTO } from "@/lib/types";
import { RestaurantImportBody } from "@/lib/validators";

export const POST = handle(async (req: Request) => {
  const user = await getCurrentUser();
  if (!user) throw new HttpError(401, "Sign in first");
  const body = await parseBody(req, RestaurantImportBody);

  const parsed = parseRestaurantCsv(body.csv, {
    mapping: body.mapping,
    defaultListType: body.defaultListType,
  });
  if (!parsed.length) {
    throw new HttpError(400, "No restaurants found in that CSV. Make sure the Name column is mapped.");
  }

  const db = await getDb();
  const existing = await db
    .select()
    .from(schema.userRestaurants)
    .where(eq(schema.userRestaurants.userId, user.id));

  const existingByKey = new Map(
    existing.map((r) => [`${r.name.toLowerCase()}|${(r.neighborhood ?? r.city ?? "").toLowerCase()}`, r]),
  );

  let imported = 0;
  let updated = 0;

  for (const item of parsed.slice(0, 500)) {
    const key = `${item.name.toLowerCase()}|${(item.neighborhood ?? item.city ?? "").toLowerCase()}`;
    const prev = existingByKey.get(key);
    if (prev) {
      await db
        .update(schema.userRestaurants)
        .set({
          cuisine: item.cuisine ?? prev.cuisine,
          neighborhood: item.neighborhood ?? prev.neighborhood,
          city: item.city ?? prev.city,
          address: item.address ?? prev.address,
          priceTier: item.priceTier ?? prev.priceTier,
          rating: item.rating ?? prev.rating,
          listType: item.listType,
          notes: item.notes ?? prev.notes,
          url: item.url ?? prev.url,
          source: "beli_csv",
        })
        .where(eq(schema.userRestaurants.id, prev.id));
      updated++;
    } else {
      await db.insert(schema.userRestaurants).values({
        id: nanoid(12),
        userId: user.id,
        name: item.name,
        cuisine: item.cuisine,
        neighborhood: item.neighborhood,
        city: item.city,
        address: item.address,
        priceTier: item.priceTier,
        rating: item.rating,
        listType: item.listType,
        notes: item.notes,
        url: item.url,
        placeId: null,
        lat: null,
        lng: null,
        source: "beli_csv",
      });
      imported++;
    }
  }

  const rows = await db
    .select()
    .from(schema.userRestaurants)
    .where(eq(schema.userRestaurants.userId, user.id))
    .orderBy(desc(schema.userRestaurants.rating), schema.userRestaurants.name);

  const restaurants: UserRestaurantDTO[] = rows.map((r) => ({
    id: r.id,
    name: r.name,
    cuisine: r.cuisine,
    neighborhood: r.neighborhood,
    city: r.city,
    address: r.address,
    priceTier: r.priceTier,
    rating: r.rating,
    listType: r.listType,
    notes: r.notes,
    url: r.url,
    placeId: r.placeId,
    lat: r.lat,
    lng: r.lng,
    source: r.source,
  }));

  return json({ imported, updated, total: parsed.length, restaurants });
});
