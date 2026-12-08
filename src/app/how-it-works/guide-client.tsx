"use client";

import {
  ArrowRight,
  Backpack,
  CalendarCheck,
  CalendarDays,
  CheckCircle2,
  Compass,
  Film,
  Link2,
  Play,
  SlidersHorizontal,
  Sparkles,
  UserCircle2,
  Utensils,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { OnboardingModal } from "@/components/onboarding-modal";
import { Badge, Button, Card } from "@/components/ui";
import { APP_NAME } from "@/lib/brand";

export function GuideClient() {
  const [tourOpen, setTourOpen] = useState(false);

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
      {/* Hero */}
      <div className="rounded-[2rem] bg-ink-900 p-7 text-white sm:p-10">
        <Badge tone="brand" className="bg-white/10 text-brand-200">
          <Sparkles className="size-3" /> Quick guide
        </Badge>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
          How {APP_NAME} works
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-300 sm:text-base">
          {APP_NAME} is like <b>When2Meet + group voting + Bay Area event discovery</b> in one link.
          Friends don&apos;t need an account — just type a name, mark when you&apos;re free, and vote on what to do.
        </p>
        <div className="mt-5 flex flex-wrap gap-2.5">
          <Button onClick={() => setTourOpen(true)}>
            <Play className="size-4" /> Take the 30-second tour
          </Button>
          <Link href="/new">
            <Button variant="secondary" className="bg-white/10 text-white ring-white/20 hover:bg-white/20">
              Start a hangout <ArrowRight className="size-4" />
            </Button>
          </Link>
        </div>
      </div>

      {/* Crucial callout for friends joining a link */}
      <div className="mt-6 rounded-2xl border border-brand-200 bg-brand-50/70 p-5">
        <h2 className="flex items-center gap-2 font-semibold text-brand-900">
          <CheckCircle2 className="size-5 text-brand-600" />
          Got sent a hangout link? Do these 2 things!
        </h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl bg-white p-3.5 ring-1 ring-brand-200/70">
            <div className="text-xs font-semibold uppercase tracking-wider text-brand-600">1. When tab</div>
            <p className="mt-1 text-sm text-ink-700">
              Click and drag on the grid to paint every time block you&apos;re free.
            </p>
          </div>
          <div className="rounded-xl bg-white p-3.5 ring-1 ring-brand-200/70">
            <div className="text-xs font-semibold uppercase tracking-wider text-brand-600">2. What tab (don&apos;t forget!)</div>
            <p className="mt-1 text-sm text-ink-700">
              Vote <b>😍 Love / 👍 OK / 🙅 Nope</b> on options <i>and</i> toss in your own ideas — including real Bay Area local events happening those days!
            </p>
          </div>
        </div>
      </div>

      {/* The 3 tabs walkthrough */}
      <section className="mt-10 space-y-5">
        <h2 className="text-xl font-semibold tracking-tight">Inside every hangout: 3 simple tabs</h2>

        {/* Tab 1: When */}
        <Card className="p-6">
          <div className="flex items-start gap-4">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
              <CalendarDays className="size-5" />
            </span>
            <div className="flex-1">
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-semibold">1. When — Find overlapping free time</h3>
                <Badge tone="green">When2Meet</Badge>
              </div>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-600">
                Paint your free 30-minute slots by clicking or dragging across the days. Your changes save automatically.
                Switch to the <b>Group heatmap</b> (or hover any block) to see who&apos;s free when — darker green means more people overlap.
              </p>
            </div>
          </div>
        </Card>

        {/* Tab 2: What */}
        <Card className="p-6">
          <div className="flex items-start gap-4">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-brand-100 text-brand-600">
              <Sparkles className="size-5" />
            </span>
            <div className="flex-1">
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-semibold">2. What — Add ideas &amp; vote</h3>
                <Badge tone="brand">Everyone can add</Badge>
              </div>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-600">
                Anyone in the hangout can suggest options and vote with <b>😍 Love (+2)</b>, <b>👍 OK (+1)</b>, or <b>🙅 Nope (-2)</b>.
                If more than half of voters say Nope, that option is automatically vetoed.
              </p>

              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl bg-ink-50 p-3.5 ring-1 ring-ink-200/60">
                  <div className="flex items-center gap-2 text-sm font-semibold text-ink-900">
                    <Backpack className="size-4 text-brand-600" /> + Our stuff
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-ink-600">
                    Automatically pools everyone&apos;s saved gear, favorite activities, and BoardGameGeek shelves so you can pick stuff friends already own.
                  </p>
                </div>
                <div className="rounded-xl bg-ink-50 p-3.5 ring-1 ring-ink-200/60">
                  <div className="flex items-center gap-2 text-sm font-semibold text-ink-900">
                    <Compass className="size-4 text-brand-600" /> + Local events
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-ink-600">
                    Browse real Bay Area concerts, markets, trivia, shows, and popups happening <b>during your hangout&apos;s dates</b> (with list &amp; map views!) and tap <b>+ Add</b>.
                  </p>
                </div>
                <div className="rounded-xl bg-ink-50 p-3.5 ring-1 ring-ink-200/60">
                  <div className="flex items-center gap-2 text-sm font-semibold text-ink-900">
                    <Film className="size-4 text-brand-600" />
                    <Utensils className="size-4 text-brand-600" /> + Movies &amp; Dining
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-ink-600">
                    In Movie or Dining hangouts (or combined <b>Dinner &amp; a movie</b>!), pick preferred Bay Area theaters &amp; showtimes, choose a meal time (Brunch/Lunch/Dinner), spot group Beli overlaps, or search restaurants by cuisine &amp; rating.
                  </p>
                </div>
                <div className="rounded-xl bg-ink-50 p-3.5 ring-1 ring-ink-200/60">
                  <div className="flex items-center gap-2 text-sm font-semibold text-ink-900">
                    <Link2 className="size-4 text-brand-600" /> + Link or idea
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-ink-600">
                    Paste a Google Maps link, Instagram post, theater link, Eventbrite, or Partiful URL — {APP_NAME} pulls the title, location, date, and preview image for you, or just type any idea.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </Card>

        {/* Tab 3: Plan */}
        <Card className="p-6">
          <div className="flex items-start gap-4">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-ink-900 text-white">
              <CalendarCheck className="size-5" />
            </span>
            <div className="flex-1">
              <h3 className="text-lg font-semibold">3. Plan — Match, customize &amp; lock it in</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-600">
                {APP_NAME} automatically pairs the group&apos;s top-voted ideas with the best overlapping times — respecting fixed event/movie showtimes, standard meal times, and back-to-back itineraries for combined hangouts.
              </p>
              <div className="mt-3 flex items-start gap-2.5 rounded-xl bg-ink-50 p-3.5 text-xs text-ink-600 ring-1 ring-ink-200/60">
                <SlidersHorizontal className="mt-0.5 size-4 shrink-0 text-brand-600" />
                <div>
                  <b className="text-ink-900">Want to try a different combo?</b> Use the <b>Explore &amp; mix</b> panel on the Plan tab to select any day/time and any option(s) — it live-checks who&apos;s free (or partially free) and everyone&apos;s votes. When ready, the host clicks <b>Lock it in</b> and hits <b>Copy plan</b> to paste the final details into the group chat!
                </div>
              </div>
            </div>
          </div>
        </Card>
      </section>

      {/* Profile / My Stuff section */}
      <Card className="mt-8 p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-brand-100 text-brand-600">
            <UserCircle2 className="size-6" />
          </span>
          <div className="flex-1">
            <h2 className="text-lg font-semibold">Set up &ldquo;My stuff&rdquo; once, use it everywhere</h2>
            <p className="mt-1 text-sm text-ink-600">
              On your <Link href="/me" className="font-medium text-brand-600 hover:underline">My stuff</Link> page, save gear you own (pickleball paddles, projector, board games via BoardGameGeek), activities you love, and restaurants from your Beli CSV. Whenever you join a hangout, your lists pool with your friends&apos; automatically — and you can view all your upcoming and past hangouts there too.
            </p>
          </div>
          <Link href="/me" className="shrink-0">
            <Button variant="secondary">Go to My stuff →</Button>
          </Link>
        </div>
      </Card>

      {/* Quick FAQ */}
      <section className="mt-10">
        <h2 className="text-xl font-semibold tracking-tight">Quick questions</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Card className="p-4">
            <h3 className="text-sm font-semibold text-ink-900">Do my friends need to create an account?</h3>
            <p className="mt-1 text-xs leading-relaxed text-ink-600">
              Nope! Anyone with the hangout link can join by just typing their name — or sign in with Google if they want their profile synced across devices.
            </p>
          </Card>
          <Card className="p-4">
            <h3 className="text-sm font-semibold text-ink-900">Can we combine Dinner + a Movie or Activity?</h3>
            <p className="mt-1 text-xs leading-relaxed text-ink-600">
              Yes! Pick <b>Dinner &amp; a movie</b> on <Link href="/new" className="text-brand-600 hover:underline">/new</Link>, mix &amp; match sections, or click <b>+ Add Dining / Movies</b> inside an existing hangout.
            </p>
          </Card>
          <Card className="p-4">
            <h3 className="text-sm font-semibold text-ink-900">What happens when an option has a set time?</h3>
            <p className="mt-1 text-xs leading-relaxed text-ink-600">
              Local events and movie showtimes have fixed start/end times, so {APP_NAME} checks exactly who is free during that slot instead of suggesting a random time.
            </p>
          </Card>
          <Card className="p-4">
            <h3 className="text-sm font-semibold text-ink-900">How do we tell the group chat once it&apos;s decided?</h3>
            <p className="mt-1 text-xs leading-relaxed text-ink-600">
              Once the host locks in the plan, click <b>Copy plan</b> on the green banner for a formatted message with date, spot, who&apos;s in, and calendar links.
            </p>
          </Card>
        </div>
      </section>

      <OnboardingModal open={tourOpen} onClose={() => setTourOpen(false)} />
    </div>
  );
}
