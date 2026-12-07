import { connection } from "next/server";
import { handle, json } from "@/lib/api";
import { searchRestaurants } from "@/lib/restaurants";

export const GET = handle(async (req: Request) => {
  await connection();
  const sp = new URL(req.url).searchParams;
  const query = sp.get("q") ?? undefined;
  const cuisine = sp.get("cuisine") ?? undefined;
  const location = sp.get("location") ?? undefined;
  const minRatingRaw = sp.get("minRating");
  const minRating = minRatingRaw ? Number.parseFloat(minRatingRaw) : undefined;
  const priceRaw = sp.get("price");
  const priceTiers = priceRaw ? priceRaw.split(",").map((s) => s.trim()).filter(Boolean) : undefined;
  const nearLatRaw = sp.get("nearLat");
  const nearLngRaw = sp.get("nearLng");
  const nearLat = nearLatRaw ? Number.parseFloat(nearLatRaw) : null;
  const nearLng = nearLngRaw ? Number.parseFloat(nearLngRaw) : null;

  return json(
    await searchRestaurants({
      query,
      cuisine,
      location,
      minRating: Number.isFinite(minRating) ? minRating : undefined,
      priceTiers,
      nearLat: nearLat != null && Number.isFinite(nearLat) ? nearLat : null,
      nearLng: nearLng != null && Number.isFinite(nearLng) ? nearLng : null,
    }),
  );
});
