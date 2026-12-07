"use client";

import clsx from "clsx";
import { Search } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

type EmojiItem = { e: string; k: string };
type EmojiGroup = { label: string; items: EmojiItem[] };

const GROUPS: EmojiGroup[] = [
  {
    label: "Sports & Active",
    items: [
      { e: "🏓", k: "pickleball ping pong table tennis paddle" },
      { e: "🎾", k: "tennis racket ball" },
      { e: "🏀", k: "basketball hoops" },
      { e: "⚽", k: "soccer football" },
      { e: "🏐", k: "volleyball beach" },
      { e: "🥏", k: "frisbee disc golf ultimate" },
      { e: "🟡", k: "spikeball roundnet" },
      { e: "🏸", k: "badminton shuttlecock" },
      { e: "⛳", k: "golf mini golf" },
      { e: "🎳", k: "bowling" },
      { e: "🧗", k: "climbing bouldering rock" },
      { e: "🚲", k: "bike cycling bicycle" },
      { e: "🛼", k: "roller skate skating" },
      { e: "🛹", k: "skateboard" },
      { e: "🏃", k: "run running jog" },
      { e: "🧘", k: "yoga stretch wellness" },
      { e: "🏊", k: "swim pool" },
      { e: "🏄", k: "surf surfing ocean" },
      { e: "⛷️", k: "ski skiing snow tahoe" },
      { e: "🏂", k: "snowboard snow tahoe" },
    ],
  },
  {
    label: "Games & Social",
    items: [
      { e: "🎲", k: "board games dice tabletop" },
      { e: "🃏", k: "cards poker uno deck" },
      { e: "🀄", k: "mahjong tiles" },
      { e: "♟️", k: "chess strategy" },
      { e: "🎮", k: "video games switch console gaming" },
      { e: "🕹️", k: "arcade retro game" },
      { e: "🎯", k: "darts target" },
      { e: "🎱", k: "pool billiards" },
      { e: "🧩", k: "puzzle jigsaw" },
      { e: "🎤", k: "karaoke sing music" },
      { e: "🔐", k: "escape room mystery" },
      { e: "❓", k: "trivia quiz" },
      { e: "🍿", k: "movie night film cinema" },
      { e: "📽️", k: "projector movie outdoor" },
      { e: "🎰", k: "casino bingo" },
      { e: "🪩", k: "disco dance party nightlife club" },
    ],
  },
  {
    label: "Outdoors & Gear",
    items: [
      { e: "🥾", k: "hike hiking trail" },
      { e: "🌲", k: "forest park nature trees" },
      { e: "🏖️", k: "beach ocean sun" },
      { e: "🧺", k: "picnic basket blanket park" },
      { e: "⛺", k: "camping tent" },
      { e: "🛶", k: "kayak canoe paddle" },
      { e: "⛵", k: "sailing boat bay" },
      { e: "🔥", k: "bonfire firepit smores" },
      { e: "🌅", k: "sunset sunrise view" },
      { e: "🔭", k: "stargazing telescope" },
      { e: "📸", k: "camera photo walk photography" },
      { e: "🪁", k: "kite wind" },
      { e: "🐶", k: "dog park pet walk" },
      { e: "🚗", k: "road trip drive" },
    ],
  },
  {
    label: "Food & Drink",
    items: [
      { e: "🌮", k: "taco mexican food" },
      { e: "🍕", k: "pizza" },
      { e: "🍜", k: "ramen noodles pho soup" },
      { e: "🍣", k: "sushi japanese" },
      { e: "🥟", k: "dumplings dim sum" },
      { e: "🍔", k: "burger" },
      { e: "🍳", k: "cook cooking brunch breakfast" },
      { e: "🥞", k: "brunch pancakes" },
      { e: "🧁", k: "bake baking pastries dessert" },
      { e: "🍦", k: "ice cream froyo dessert" },
      { e: "🧋", k: "boba bubble tea" },
      { e: "☕", k: "coffee cafe espresso" },
      { e: "🍵", k: "matcha tea" },
      { e: "🍻", k: "beer bar brewery drinks" },
      { e: "🍷", k: "wine tasting bar" },
      { e: "🍸", k: "cocktail bar drinks" },
      { e: "🍖", k: "bbq grill barbecue" },
      { e: "🍲", k: "hotpot potluck dinner" },
    ],
  },
  {
    label: "Arts, Music & Culture",
    items: [
      { e: "🎶", k: "music concert live" },
      { e: "🎸", k: "band rock guitar live music" },
      { e: "🎧", k: "dj edm club rave" },
      { e: "🎭", k: "theater comedy show play" },
      { e: "😂", k: "comedy standup laugh" },
      { e: "🎨", k: "art paint pottery craft" },
      { e: "🏛️", k: "museum gallery" },
      { e: "📚", k: "book club reading bookstore" },
      { e: "🎪", k: "street fair market festival popup" },
      { e: "🛍️", k: "shopping thrift vintage flea market" },
      { e: "🎟️", k: "tickets event show" },
      { e: "✨", k: "sparkle special fun" },
      { e: "🎉", k: "party celebrate birthday" },
      { e: "💡", k: "idea custom" },
    ],
  },
];

export function EmojiPicker({
  value,
  onChange,
  fallback = "✨",
  align = "left",
  className,
}: {
  value: string;
  onChange: (emoji: string) => void;
  fallback?: string;
  align?: "left" | "right";
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    return () => setOpen(false);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return GROUPS;
    return GROUPS.map((g) => ({
      label: g.label,
      items: g.items.filter((it) => it.k.includes(term) || it.e === term),
    })).filter((g) => g.items.length > 0);
  }, [q]);

  return (
    <div ref={rootRef} className={clsx("relative shrink-0", className)}>
      <button
        type="button"
        onClick={() => {
          setOpen((o) => !o);
          setQ("");
        }}
        title="Pick an emoji"
        aria-label="Pick an emoji"
        aria-expanded={open}
        className={clsx(
          "flex h-11 w-11 items-center justify-center rounded-xl bg-white text-xl ring-1 transition hover:bg-ink-50 focus:outline-none focus:ring-2 focus:ring-brand-400",
          open ? "ring-brand-400 bg-brand-50/40" : "ring-ink-200",
        )}
      >
        {value || fallback}
      </button>

      {open && (
        <div
          className={clsx(
            "absolute top-12 z-50 w-72 overflow-hidden rounded-2xl bg-white shadow-pop ring-1 ring-ink-200 animate-pop-in",
            align === "right" ? "right-0" : "left-0",
          )}
        >
          <div className="border-b border-ink-100 p-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-400" />
              <input
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search emoji (e.g. mahjong, boba)…"
                className="h-8 w-full rounded-lg bg-ink-50 pl-8 pr-2 text-xs text-ink-900 placeholder:text-ink-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-400"
              />
            </div>
          </div>
          <div className="max-h-60 overflow-y-auto p-2">
            {filtered.length === 0 ? (
              <p className="py-4 text-center text-xs text-ink-500">No matching emojis.</p>
            ) : (
              filtered.map((g) => (
                <div key={g.label} className="mb-2 last:mb-0">
                  <div className="px-1 pb-1 text-[10px] font-semibold uppercase tracking-wider text-ink-400">
                    {g.label}
                  </div>
                  <div className="grid grid-cols-7 gap-0.5">
                    {g.items.map((it) => (
                      <button
                        key={it.e}
                        type="button"
                        onClick={() => {
                          onChange(it.e);
                          setOpen(false);
                        }}
                        className={clsx(
                          "flex size-9 items-center justify-center rounded-lg text-xl transition hover:scale-110 hover:bg-ink-100",
                          value === it.e && "bg-brand-100 ring-1 ring-brand-300",
                        )}
                      >
                        {it.e}
                      </button>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
