import { nanoid } from "nanoid";
import { getDb, schema } from "@/db";
import { handle, HttpError, json, parseBody } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { ActivityBody } from "@/lib/validators";

export const POST = handle(async (req: Request) => {
  const user = await getCurrentUser();
  if (!user) throw new HttpError(401, "Tell us your name first");
  const body = await parseBody(req, ActivityBody);
  const db = await getDb();
  const row = {
    id: nanoid(12),
    userId: user.id,
    title: body.title,
    emoji: body.emoji ?? null,
    category: body.category ?? null,
    kind: body.kind,
    notes: body.notes ?? null,
  };
  await db.insert(schema.userActivities).values(row);
  return json({ item: row }, { status: 201 });
});
