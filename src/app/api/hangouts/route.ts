import { customAlphabet } from "nanoid";
import { getDb, schema } from "@/db";
import { handle, HttpError, json, parseBody } from "@/lib/api";
import { getCurrentUser, getOrCreateUser } from "@/lib/auth";
import { listMyHangouts } from "@/lib/hangouts";
import { normalizeMealType, normalizeModules } from "@/lib/modules";
import { daysBetween } from "@/lib/time";
import { CreateHangoutBody } from "@/lib/validators";

// Short, unambiguous, URL-friendly ids for share links.
const hangoutId = customAlphabet("23456789abcdefghjkmnpqrstuvwxyz", 8);

export const GET = handle(async () => {
  const user = await getCurrentUser();
  if (!user) return json({ hangouts: [] });
  return json({ hangouts: await listMyHangouts(user.id) });
});

export const POST = handle(async (req: Request) => {
  const body = await parseBody(req, CreateHangoutBody);
  if (daysBetween(body.startDate, body.endDate) > 13) throw new HttpError(400, "Pick a range of 14 days or less");
  const user = await getOrCreateUser(body.hostName);
  if (!user) throw new HttpError(401, "Tell us your name first");

  const db = await getDb();
  const id = hangoutId();
  await db.insert(schema.hangouts).values({
    id,
    title: body.title,
    description: body.description ?? null,
    hostId: user.id,
    startDate: body.startDate,
    endDate: body.endDate,
    dayStartMin: body.dayStartMin,
    dayEndMin: body.dayEndMin,
    minDurationMin: body.minDurationMin,
    modules: normalizeModules(body.modules),
    preferredTheaters: body.preferredTheaters ?? [],
    mealType: normalizeMealType(body.mealType),
  });
  await db.insert(schema.participants).values({ hangoutId: id, userId: user.id });
  return json({ id }, { status: 201 });
});
