# 🤙 Kickit: plan hangouts with friends

Find things to do around the Bay, pool everyone's favorite activities (pickleball paddles, Catan, karaoke), share one link, and let the app find the best **time** and **plan** for the group.

- **Your stuff**: save gear you own and activities you love
- **Discover**: daily-scraped events from Funcheap SF, Eventbrite, DoTheBay, SF Station (+ Ticketmaster & EDMTrain with free API keys), with prices, times, neighborhoods
- **Hangouts**: date range, When2Meet-style drag grid, Love/OK/Nope voting, paste any link (IG popup, street fair)
- **Plan**: ranked recommendations pairing activities with times everyone can make; the host locks it in, and everyone gets Google Calendar / .ics links
- **No passwords**: friends type their name; a personal login link moves you to another device

See [docs/DESIGN.md](docs/DESIGN.md) for architecture and decisions.

## Stack

| | |
|---|---|
| App | Next.js 16 (App Router, Cache Components) · React 19 · TypeScript · Tailwind v4 |
| Data | Postgres via Drizzle ORM: **PGlite** (embedded) locally, **Supabase** in production |
| Scraping | `fetch` + `cheerio`, schema.org JSON-LD / microdata parsers |
| Hosting | **Vercel** (free Hobby) + Vercel Cron (daily scrape) |
| Tests | Vitest (recommendation engine, scrapers against saved pages, time utils) |

## Local development

Requires Node 20.9+ (`nvm install 22`).

```bash
npm install
npm run dev                 # http://localhost:3000, no database setup needed
npm run scrape              # pull ~1,000+ Bay Area events for the next 10 days
```

The local database lives in `.data/pglite` and is created and migrated automatically. Delete that folder to reset.

Optional demo data (4 friends, availability, votes):

```bash
# PGlite is single-process: stop `npm run dev` first
npm run seed                # prints a hangout URL + "sign in as" links
```

Other scripts:

| Command | |
|---|---|
| `npm test` | unit tests |
| `npm run typecheck` / `npm run lint` | static checks |
| `npm run db:generate` | create a new SQL migration after editing `src/db/schema.ts` |
| `npm run db:migrate` | apply migrations (PGlite locally, or `DATABASE_URL`) |
| `npm run scrape -- --days 14 --only funcheap,eventbrite` | scrape specific sources |
| `bash scripts/smoke-test.sh` | end-to-end API test against a running server |

## Deploying (free): Vercel + Supabase

> Heroku no longer has a free tier. Vercel Hobby + Supabase Free covers this app at $0 for personal use.

### 1. Supabase (database)

1. Create a project at [supabase.com](https://supabase.com) (region: `us-west-1`).
2. Click **Connect** in the top bar → **Connection string**, then replace `[YOUR-PASSWORD]` in each:
   - **Transaction pooler** URI (port `6543`) → `DATABASE_URL`
   - **Session pooler** URI (port `5432`) → `DIRECT_URL` (used for migrations)

### 2. GitHub

```bash
git init && git add -A && git commit -m "Initial commit"
gh repo create kickit --private --source=. --push   # or create the repo on github.com
```

### 3. Vercel (app + cron)

1. [vercel.com/new](https://vercel.com/new) → import the repo (framework: Next.js; the build command comes from `vercel.json`).
2. Add **Environment Variables**:

   | Name | Value |
   |---|---|
   | `DATABASE_URL` | Supabase transaction pooler URI |
   | `DIRECT_URL` | Supabase session pooler URI |
   | `CRON_SECRET` | any long random string (`openssl rand -hex 32`) |
   | `GOOGLE_CLIENT_ID` | *(optional)* Google Cloud OAuth 2.0 Web Client ID |
   | `GOOGLE_CLIENT_SECRET` | *(optional)* Google Cloud OAuth 2.0 Client Secret |
   | `BGG_API_TOKEN` | *(optional)* [boardgamegeek.com/applications](https://boardgamegeek.com/applications) (BGG CSV upload works without it) |
   | `TICKETMASTER_API_KEY` | *(optional)* [developer.ticketmaster.com](https://developer.ticketmaster.com) |
   | `EDMTRAIN_API_KEY` | *(optional)* [edmtrain.com/api-documentation](https://edmtrain.com/api-documentation) |

3. Deploy. The build runs migrations against Supabase (`npm run vercel-build`).
4. Seed events right away instead of waiting for the cron:
   ```bash
   curl -H "Authorization: Bearer $CRON_SECRET" https://<your-app>.vercel.app/api/cron/scrape
   ```

Vercel Cron then calls `/api/cron/scrape` daily at 13:00 UTC (5 AM Pacific); see `vercel.json`. Hobby crons run once per day.

### Alternative: Google Cloud Run

Works too (free tier is generous), but needs more setup: a Dockerfile (`output: "standalone"`), Cloud Scheduler hitting `/api/cron/scrape` with the bearer token, and the same Supabase env vars. Vercel is simpler for Next.js.

## Project layout

```
src/
  app/
    page.tsx, home-client.tsx      Home
    me/                            Profile + activity library
    new/                           Create hangout
    h/[id]/                        Hangout: When / What / Plan tabs
    discover/                      Event browser
    api/                           REST route handlers (+ cron)
  components/                      UI kit, availability grid, event card
  db/                              Drizzle schema + client (PGlite / Postgres)
  lib/
    recommend.ts                   Recommendation engine (pure, unit-tested)
    scrapers/                      One file per source + shared JSON-LD/microdata parsers
    geo.ts, categories.ts          Neighborhood + category inference
    auth.ts                        Cookie-token "soft accounts"
drizzle/                           SQL migrations
scripts/                           migrate, scrape, seed, smoke test
tests/                             Vitest + saved HTML fixtures
```

## Notes & limitations

- **Scrapers** depend on third-party markup. Each source is isolated (one failing never blocks others), runs are logged in `scrape_runs`, and parsers are tested against saved pages in `tests/fixtures/`. If a site changes, refresh the fixture and adjust its parser.
- **Instagram** has no public API and blocks scrapers, so use "Link or idea" to paste a post; we read whatever OpenGraph data is available and you fill in the rest.
- **Identity** is intentionally lightweight. Anyone with a hangout link can join; anyone with your personal login link can act as you.
- All times are Bay Area local (`America/Los_Angeles`).
