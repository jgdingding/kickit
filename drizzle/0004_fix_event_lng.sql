-- Fix Bay Area longitudes whose minus sign was stripped (+122.x -> -122.x)
UPDATE "events"
SET "lng" = -"lng"
WHERE "lng" > 121.0 AND "lng" < 123.5 AND "lat" >= 36.8 AND "lat" <= 38.9;
--> statement-breakpoint
-- Clear any coordinates still outside the Bay Area bounding box so they fall back cleanly
UPDATE "events"
SET "lat" = NULL, "lng" = NULL
WHERE "lat" IS NOT NULL AND ("lat" < 36.8 OR "lat" > 38.9 OR "lng" < -123.5 OR "lng" > -121.0);
