import { desc, eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { getDb, schema } from "@/db";
import { handle, HttpError, json, parseBody } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import type { UserRestaurantDTO } from "@/lib/types";
import { RestaurantBody } from "@/lib/validators";

export const GET = handle(async () => {
  const user = await getCurrentUser();
  if (!user) throw new HttpError(401, "Sign in first");
  const db = await getDb();
  const rows = await db
    .select()
    .from(schema.userRestaurants)
    .where(eq(schema.userRestaurants.userId, user.id))
    .orderBy(desc(schema.userRestaurants.rating), schema.userRestaurants.name);
  return json<{ restaurants: UserRestaurantDTO[] }>({
    restaurants: rows.map((r) => ({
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
    })),
  });
});

export const POST = handle(async (req: Request) => {
  const user = await getCurrentUser();
  if (!user) throw new HttpError(401, "Sign in first");
  const body = await parseBody(req, RestaurantBody);
  const db = await getDb();
  const id = nanoid(12);
  const row = {
    id,
    userId: user.id,
    name: body.name,
    cuisine: body.cuisine || null,
    neighborhood: body.neighborhood || null,
    city: body.city || null,
    address: body.address || null,
    priceTier: body.priceTier || null,
    rating: body.rating ?? null,
    listType: body.listType,
    notes: body.notes || null,
    url: body.url || null,
    placeId: body.placeId || null,
    lat: body.lat ?? null,
    lng: body.lng ?? null,
    source: body.source,
  };
  await db.insert(schema.userRestaurants).values(row);
  const { userId: _omit, ...dto } = row;
  void _omit;
  return json<{ restaurant: UserRestaurantDTO }>({ restaurant: dto }, { status: 201 });
});
