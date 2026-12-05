/**
 * Creates a demo hangout with 4 friends, availability, gear and votes so you can
 * see the Plan tab in action. Prints a link that signs you in as the host.
 *
 *   npm run seed
 *
 * With local PGlite, stop `npm run dev` first (PGlite is single-process).
 */
import "./env";
import { nanoid } from "nanoid";
import { getDb, schema } from "../src/db";
import { queryEvents } from "../src/lib/events";
import { slotKey, thisWeekend } from "../src/lib/time";
import { createHash, randomBytes } from "node:crypto";

const hash = (t: string) => createHash("sha256").update(t).digest("hex");

function hours(date: string, from: number, to: number) {
  const out: string[] = [];
  for (let m = from * 60; m < to * 60; m += 30) out.push(slotKey(date, m));
  return out;
}

async function main() {
  const db = await getDb();
  const wk = thisWeekend();
  const [d1, d2] = [wk.start, wk.end];

  const people = ["Justin", "Maya", "Leo", "Priya"].map((name) => {
    const token = randomBytes(24).toString("base64url");
    return { id: nanoid(12), name, token, tokenHash: hash(token) };
  });
  await db.insert(schema.users).values(people.map(({ id, name, tokenHash }) => ({ id, name, tokenHash })));
  const [justin, maya, leo, priya] = people;

  await db.insert(schema.userActivities).values([
    { id: nanoid(12), userId: justin.id, title: "Pickleball", emoji: "🏓", kind: "own", category: "sports" },
    { id: nanoid(12), userId: justin.id, title: "Board games", emoji: "🎲", kind: "own", category: "games" },
    { id: nanoid(12), userId: maya.id, title: "Karaoke", emoji: "🎤", kind: "love", category: "games" },
    { id: nanoid(12), userId: leo.id, title: "Spikeball", emoji: "🟡", kind: "own", category: "sports" },
    { id: nanoid(12), userId: priya.id, title: "Hiking", emoji: "🥾", kind: "love", category: "outdoors" },
  ]);

  const hangoutId = nanoid(8).toLowerCase();
  await db.insert(schema.hangouts).values({
    id: hangoutId,
    title: "Weekend hang 🌞",
    description: "Let's do something fun before the holidays!",
    hostId: justin.id,
    startDate: d1,
    endDate: d2,
    dayStartMin: 10 * 60,
    dayEndMin: 23 * 60,
    minDurationMin: 120,
  });

  const avail: Record<string, string[]> = {
    [justin.id]: [...hours(d1, 12, 22), ...hours(d2, 10, 16)],
    [maya.id]: [...hours(d1, 14, 23), ...hours(d2, 11, 14)],
    [leo.id]: [...hours(d1, 10, 18), ...hours(d2, 10, 18)],
    [priya.id]: [...hours(d1, 13, 20)],
  };
  await db.insert(schema.participants).values(
    people.map((p) => ({ hangoutId, userId: p.id, availability: avail[p.id], respondedAt: new Date() })),
  );

  const opt = (o: Partial<typeof schema.options.$inferInsert> & { title: string; addedBy: string }) => ({
    id: nanoid(12),
    hangoutId,
    type: "custom" as const,
    ...o,
  });
  const options = [
    opt({ type: "library", title: "Pickleball", emoji: "🏓", hasGear: true, addedBy: justin.id, ownerId: justin.id }),
    opt({ type: "library", title: "Karaoke", emoji: "🎤", addedBy: maya.id, ownerId: maya.id }),
    opt({ type: "library", title: "Spikeball", emoji: "🟡", hasGear: true, addedBy: justin.id, ownerId: leo.id, location: "Dolores Park" }),
    opt({ type: "custom", title: "Taco crawl in the Mission", emoji: "🌮", addedBy: priya.id, location: "Mission District" }),
  ];
  const events = await queryEvents({ from: d1, to: d2, limit: 50 });
  const ev = events.find((e) => e.startTime && e.imageUrl) ?? events[0];
  if (ev) {
    options.push(
      opt({
        type: "event",
        title: ev.title,
        emoji: "🎟️",
        url: ev.url,
        imageUrl: ev.imageUrl,
        location: ev.venue,
        date: ev.date,
        startTime: ev.startTime,
        endTime: ev.endTime,
        isFree: ev.isFree,
        priceText: ev.priceText,
        eventId: ev.id,
        addedBy: maya.id,
      }),
    );
  }
  await db.insert(schema.options).values(options);

  const v = (o: number, u: { id: string }, value: number) => ({ optionId: options[o].id, userId: u.id, value });
  await db.insert(schema.votes).values([
    v(0, justin, 2), v(0, leo, 2), v(0, maya, 1), v(0, priya, -2),
    v(1, maya, 2), v(1, justin, 1), v(1, leo, -2), v(1, priya, -2),
    v(2, leo, 2), v(2, justin, 2), v(2, priya, 1),
    v(3, priya, 2), v(3, maya, 2), v(3, justin, 2), v(3, leo, 1),
    ...(options[4] ? [v(4, maya, 2), v(4, justin, 1)] : []),
  ]);

  const base = process.env.APP_URL || "http://localhost:3000";
  console.log("\n✓ Demo hangout created\n");
  console.log(`  Hangout:            ${base}/h/${hangoutId}`);
  console.log(`  Sign in as Justin:  ${base}/api/claim?t=${justin.token}`);
  console.log(`  Sign in as Maya:    ${base}/api/claim?t=${maya.token}\n`);
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
