# Hangout Planner: Design

## Decisions

| Area | Choice | Why |
| --- | --- | --- |
| Framework | Next.js (App Router) + React + TypeScript | One codebase for UI + API routes + cron endpoint |
| Styling | Tailwind CSS v4, `lucide-react` icons, Geist font (bundled locally) | Fast to iterate, no runtime CSS cost |
| Database | Postgres via **Drizzle ORM** | Typed queries, SQL migrations |
| DB (prod) | **Supabase** free tier (Postgres + connection pooler) | Free 500 MB Postgres |
| DB (local) | **PGlite** (embedded Postgres in WASM, stored in `.data/`) | Zero setup: `npm run dev` just works, same SQL as prod |
| Hosting | **Vercel** Hobby (free) | Native Next.js, free daily cron for scraping |
| Identity | Name-only "soft accounts" (httpOnly cookie token) | No passwords; friends join by typing a name |
| Live updates | SWR polling (5s) on hangout pages | Works with any Postgres, no realtime config needed |
| Timezone | Everything in Bay Area wall-clock time (`America/Los_Angeles`) | v1 is SF Bay Area only; avoids TZ bugs |

## Core concepts

```mermaid
erDiagram
  users ||--o{ user_activities : "owns / loves"
  users ||--o{ hangouts : hosts
  hangouts ||--o{ participants : has
  users ||--o{ participants : joins
  hangouts ||--o{ options : "activity candidates"
  options ||--o{ votes : receives
  events ||--o{ options : "can become"
```

- **User**: a name plus a secret cookie token. "Account" = this browser. (Future: optional email magic-link to sync devices.)
- **My activities (library)**: things a user *owns* (pickleball paddles, Catan) or *loves* (karaoke, hiking).
- **Event**: a scraped, dated thing happening in the Bay Area (title, date/time, venue, address, neighborhood, price).
- **Hangout**: date range, daily hour window, min duration. Has a share link `/h/<id>`.
- **Option**: an activity candidate inside a hangout. Comes from a library item, a scraped event (fixed time), a pasted link (IG popup, street fair), or a free-text idea.
- **Vote**: Love (+2) / OK (+1) / Nope (−2) per option per participant.
- **Availability**: per participant, a set of 30-min slot keys like `2026-12-05T14:30`.

## User flows

1. **Profile** (`/me`): enter name, then add activities from quick-pick chips or custom ones; mark each as *I own this* or *I love this*.
2. **Create a hangout** (`/new`): title, date range ("This weekend" preset), daily hours, minimum length.
3. **Hangout page** (`/h/[id]`), with three tabs:
   - **When**: When2Meet-style drag grid. Toggle between "Mine" and "Group" heatmap (hover shows who's free).
   - **What**: options list with Love/OK/Nope buttons. Add from *My activities*, *Events this weekend* (filtered to the hangout's dates), *Paste a link*, or *Custom idea*.
   - **Plan**: ranked recommendations, which pair activities with time windows, list attendees, and give reasons. The host can lock in a plan, after which everyone sees it plus "Add to Google Calendar" and ".ics" links.
4. **Share**: copy link / native share sheet. Friends open it, type a name, and they're in.
5. **Discover** (`/discover`): browse scraped events by date, price (free / under \$20 / any), category, and neighborhood.

## Recommendation engine (`src/lib/recommend.ts`)

1. **Heatmap**: count available participants per slot.
2. **Windows**: for each day and each threshold *k* from N down to max(2, ⌈N/2⌉), find maximal runs of slots where ≥ k people are free and the run is ≥ min duration. Attendees = people free for the whole run. Score = attendees² × 10 + hours (capped). Dedupe, keep the top windows.
3. **Activity score**: Σ votes (Love +2, OK +1, Nope −2), plus a bonus when someone *owns* the gear. Options with more Nopes than positive votes are vetoed.
4. **Pairing**:
   - *Timed events*: score = activity score × fraction of participants free during the event's time.
   - *Flexible activities*: paired with the best windows.
5. Output the top N `{option, start, end, attendees, score, reasons[]}`.

## Scraping (`src/lib/scrapers/*`)

| Source | Method | Price | Time |
| --- | --- | --- | --- |
| Funcheap SF | Per-day archive pages (`sf.funcheap.com/YYYY/MM/DD/`), JSON-LD `Event` | ✅ | ✅ |
| Eventbrite | Search page `__SERVER_DATA__` (falls back to JSON-LD) | ❌ | ✅ |
| DoTheBay | Day pages, schema.org microdata | ❌ | ✅ |
| SF Station | Calendar page by date, schema.org microdata | ❌ | text only |
| Ticketmaster | Discovery API (free key, `TICKETMASTER_API_KEY`) | ✅ | ✅ |
| EDMTrain | Official API (free key, `EDMTRAIN_API_KEY`) | ❌ | ✅ |
| Instagram / anything | "Paste a link": server reads OpenGraph/JSON-LD to prefill; the user edits price, time, and place | manual | manual |

- Runs daily via Vercel Cron → `GET /api/cron/scrape` (protected by `CRON_SECRET`), and locally via `npm run scrape`.
- Upserts on `(source, source_id)`, scrapes the next 10 days, and deletes events older than 2 days.
- Neighborhoods are derived from lat/lng (nearest centroid) or from the city/ZIP in the address.
- Each scraper is isolated: one failing source doesn't break the others. Results are logged in `scrape_runs`.

## Roadmap (post-v1)

- Optional email magic-link (Supabase Auth) to use the same profile on multiple devices
- Supabase Realtime instead of polling
- Notifications (email/SMS) when everyone has responded
- Weather-aware suggestions for outdoor activities
- More cities
