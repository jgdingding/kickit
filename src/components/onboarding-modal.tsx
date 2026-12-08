"use client";

import clsx from "clsx";
import { ArrowLeft, ArrowRight, Backpack, CalendarCheck, CalendarDays, Check, Film, Link2, Sparkles, Utensils } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button, Modal } from "@/components/ui";
import { APP_NAME } from "@/lib/brand";

const TOUR_STORAGE_KEY = "kickit_tour_v1_done";

export function hasSeenTour(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(TOUR_STORAGE_KEY) === "1";
  } catch {
    return true;
  }
}

export function markTourSeen(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(TOUR_STORAGE_KEY, "1");
  } catch {
    /* ignore private mode errors */
  }
}

const STEPS = [
  {
    badge: "Step 1 of 3 · When tab",
    title: "Paint when you're free",
    body: "Click and drag on the calendar grid to mark every 30-minute block you're available. Just like When2Meet — darker green means more of the group is free at the same time.",
    visual: (
      <div className="rounded-2xl bg-ink-50 p-4 ring-1 ring-ink-200/70">
        <div className="mb-2 flex items-center justify-between text-xs font-medium text-ink-500">
          <span className="flex items-center gap-1.5 text-ink-800">
            <CalendarDays className="size-4 text-brand-600" /> When
          </span>
          <span>Darker green = more people free</span>
        </div>
        <div className="grid grid-cols-3 gap-1.5 text-center text-[11px] font-medium text-ink-500">
          <div>Fri</div>
          <div>Sat</div>
          <div>Sun</div>
          {[
            "bg-emerald-100", "bg-emerald-300", "bg-ink-100",
            "bg-emerald-300", "bg-emerald-500 text-white", "bg-emerald-200",
            "bg-emerald-200", "bg-emerald-500 text-white", "bg-emerald-300",
          ].map((bg, i) => (
            <div key={i} className={clsx("flex h-7 items-center justify-center rounded-lg", bg)}>
              {i === 4 || i === 7 ? "4/4 ✓" : ""}
            </div>
          ))}
        </div>
      </div>
    ),
  },
  {
    badge: "Step 2 of 3 · What tab (don't skip!)",
    title: "Vote on ideas — and add your own",
    body: "After marking your availability, switch to the What tab! Vote 😍 Love, 👍 OK, or 🙅 Nope on existing options, AND add ideas of your own — including real Bay Area local events happening during those dates.",
    visual: (
      <div className="space-y-2.5 rounded-2xl bg-ink-50 p-4 ring-1 ring-ink-200/70">
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="flex items-center gap-2 rounded-xl bg-white p-2.5 ring-1 ring-ink-200/70">
            <Backpack className="size-4 shrink-0 text-brand-600" />
            <div>
              <div className="font-semibold text-ink-900">+ Our stuff</div>
              <div className="text-[11px] text-ink-500">Group gear &amp; games</div>
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-xl bg-white p-2.5 ring-1 ring-brand-300">
            <CalendarDays className="size-4 shrink-0 text-brand-600" />
            <div>
              <div className="font-semibold text-ink-900">+ Local events</div>
              <div className="text-[11px] text-ink-500">Live Bay Area picks</div>
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-xl bg-white p-2.5 ring-1 ring-ink-200/70">
            <span className="flex shrink-0 gap-0.5 text-brand-600">
              <Film className="size-3.5" />
              <Utensils className="size-3.5" />
            </span>
            <div>
              <div className="font-semibold text-ink-900">+ Movies &amp; Dining</div>
              <div className="text-[11px] text-ink-500">Showtimes &amp; Beli</div>
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-xl bg-white p-2.5 ring-1 ring-ink-200/70">
            <Link2 className="size-4 shrink-0 text-brand-600" />
            <div>
              <div className="font-semibold text-ink-900">+ Link or idea</div>
              <div className="text-[11px] text-ink-500">Maps, IG, anything</div>
            </div>
          </div>
        </div>
        <div className="flex items-center justify-between rounded-xl bg-white px-3 py-2 text-xs ring-1 ring-ink-200/70">
          <span className="font-medium text-ink-800">Vote on every option:</span>
          <span className="flex gap-1.5">
            <span className="rounded-full bg-brand-500 px-2 py-0.5 font-medium text-white">😍 Love</span>
            <span className="rounded-full bg-ink-100 px-2 py-0.5 text-ink-700">👍 OK</span>
            <span className="rounded-full bg-ink-100 px-2 py-0.5 text-ink-700">🙅 Nope</span>
          </span>
        </div>
      </div>
    ),
  },
  {
    badge: "Step 3 of 3 · Plan tab",
    title: "See the best match & lock it in",
    body: "Kickit combines everyone's availability and votes to suggest the best time and plan (or a back-to-back itinerary for combined hangouts). Anyone can test custom times & options, and the host locks it in with 1-click Copy plan & calendar links.",
    visual: (
      <div className="space-y-2 rounded-2xl bg-emerald-50 p-4 ring-1 ring-emerald-200/80">
        <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-700">
          <CalendarCheck className="size-4" /> Top pick
        </div>
        <div className="text-sm font-semibold text-ink-900">🍽️ Nopa → 🎬 Dune at Alamo Drafthouse</div>
        <div className="text-xs text-ink-600">Sat, Dec 12 · 5:45 PM – 9:45 PM · Everyone&apos;s free (4/4)</div>
        <div className="flex flex-wrap gap-1.5 pt-1 text-[11px] font-medium">
          <span className="rounded-full bg-emerald-600 px-2.5 py-1 text-white">📋 Copy plan</span>
          <span className="rounded-full bg-white px-2.5 py-1 text-emerald-800 ring-1 ring-emerald-200">Google Cal</span>
          <span className="rounded-full bg-white px-2.5 py-1 text-emerald-800 ring-1 ring-emerald-200">.ics</span>
        </div>
      </div>
    ),
  },
];

export function OnboardingModal({
  open,
  onClose,
  onFinish,
}: {
  open: boolean;
  onClose: () => void;
  onFinish?: () => void;
}) {
  const [step, setStep] = useState(0);
  const cur = STEPS[step];
  const isLast = step === STEPS.length - 1;

  const finish = () => {
    markTourSeen();
    setStep(0);
    onClose();
    onFinish?.();
  };

  return (
    <Modal
      open={open}
      onClose={finish}
      title={`How ${APP_NAME} works`}
      footer={
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {STEPS.map((s, i) => (
              <button
                key={s.badge}
                type="button"
                onClick={() => setStep(i)}
                aria-label={`Step ${i + 1}`}
                className={clsx(
                  "h-2 rounded-full transition-all",
                  i === step ? "w-6 bg-brand-500" : "w-2 bg-ink-200 hover:bg-ink-300",
                )}
              />
            ))}
          </div>
          <div className="flex items-center gap-2">
            {step > 0 ? (
              <Button variant="ghost" size="sm" onClick={() => setStep((s) => s - 1)}>
                <ArrowLeft className="size-3.5" /> Back
              </Button>
            ) : (
              <Button variant="ghost" size="sm" onClick={finish}>
                Skip
              </Button>
            )}
            {isLast ? (
              <Button size="sm" onClick={finish}>
                <Check className="size-4" /> Got it!
              </Button>
            ) : (
              <Button size="sm" onClick={() => setStep((s) => s + 1)}>
                Next <ArrowRight className="size-3.5" />
              </Button>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
          <Sparkles className="size-3.5" /> {cur.badge}
        </div>
        <div>
          <h3 className="text-xl font-semibold tracking-tight text-ink-900">{cur.title}</h3>
          <p className="mt-1.5 text-sm leading-relaxed text-ink-600">{cur.body}</p>
        </div>
        {cur.visual}
        <p className="text-xs text-ink-400">
          Want the full guide? Visit{" "}
          <Link href="/how-it-works" onClick={finish} className="font-medium text-brand-600 hover:underline">
            How it works →
          </Link>
        </p>
      </div>
    </Modal>
  );
}
