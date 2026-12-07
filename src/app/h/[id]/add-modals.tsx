"use client";

import clsx from "clsx";
import { ChevronDown, ChevronUp, Clock, LayoutGrid, Map as MapIcon, Search, Users, Wand2 } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import useSWR from "swr";
import { EmojiPicker } from "@/components/emoji-picker";
import { EventCard } from "@/components/event-card";
import { EventMap } from "@/components/event-map";
import { Badge, Button, Chip, Field, Input, Modal, Textarea, useToast } from "@/components/ui";
import { CATEGORIES, categoryEmoji, QUICK_ACTIVITIES, type CategoryKey } from "@/lib/categories";
import { api, fetcher, useMe } from "@/lib/client";
import type { HangoutModule } from "@/lib/modules";
import { dateRange, formatDate } from "@/lib/time";
import { formatPrice, type BoardGameDTO, type EventDTO, type HangoutDTO, type LibraryItemDTO, type OptionDTO, type UnfurlResult } from "@/lib/types";
import { formatPlayers } from "@/app/me/board-games-section";
import type { OptionActions } from "./what-tab";

type ModalProps = { open: boolean; onClose: () => void; data: HangoutDTO; actions: OptionActions };

// ---------------------------------------------------------------------------
// From my library
// ---------------------------------------------------------------------------

export function AddLibraryModal({ open, onClose, data, actions }: ModalProps) {
  const { library, boardGames: myGames, mutate } = useMe();
  const toast = useToast();
  const meId = data.me!.id;
  const isHost = data.me!.isHost;
  const existingByTitle = useMemo(() => {
    const map = new Map<string, OptionDTO>();
    for (const o of data.options) map.set(o.title.toLowerCase(), o);
    return map;
  }, [data.options]);
  const canRemove = (o: OptionDTO) => o.addedBy === meId || isHost;
  const friends = data.groupLibrary.filter((g) => g.userId !== meId);
  const gamesByUser = useMemo(() => {
    const map = new Map<string, BoardGameDTO[]>();
    for (const g of data.groupBoardGames) map.set(g.userId, g.games);
    if (myGames.length) map.set(meId, myGames);
    return map;
  }, [data.groupBoardGames, myGames, meId]);
  const groupSize = data.participants.length;

  const remove = (opt: OptionDTO) => {
    actions.removeOption(opt);
    toast(`Removed ${opt.title}`);
  };

  const add = (
    item: {
      title: string;
      emoji?: string | null;
      kind: "own" | "love";
      category?: string | null;
      description?: string | null;
      imageUrl?: string | null;
      url?: string | null;
    },
    opts: { saveToLibrary?: boolean; ownerId?: string; ownerName?: string } = {},
  ) => {
    if (opts.saveToLibrary) {
      // Save to user's personal library in the background without blocking hangout add.
      void api<{ item: LibraryItemDTO }>("POST", "/api/me/activities", item)
        .then(({ item: saved }) => {
          mutate((cur) => (cur ? { ...cur, library: [...cur.library, saved] } : cur), { revalidate: false });
        })
        .catch(() => {});
    }
    actions.addOption({
      type: "library",
      title: item.title,
      emoji: item.emoji ?? null,
      description: item.description ?? null,
      imageUrl: item.imageUrl ?? null,
      url: item.url ?? null,
      hasGear: item.kind === "own",
      ownerId: opts.ownerId ?? null,
      ownerName: opts.ownerName ?? null,
    });
    toast(`Added ${item.emoji ?? ""} ${item.title}${opts.ownerName ? ` (${opts.ownerName}'s)` : ""}`);
  };

  const addGame = (g: BoardGameDTO, ownerId?: string, ownerName?: string) => {
    const players = formatPlayers(g.minPlayers, g.maxPlayers);
    const meta = [players ? `${players} players` : null, g.playingTime ? `~${g.playingTime} min` : null, g.rating ? `BGG ★ ${g.rating}` : null]
      .filter(Boolean)
      .join(" · ");
    return add(
      {
        title: g.title,
        emoji: "🎲",
        kind: "own",
        description: meta || null,
        imageUrl: g.thumbnailUrl,
        url: g.url,
      },
      { ownerId, ownerName },
    );
  };

  const inLib = new Set(library.map((l) => l.title.toLowerCase()));
  const suggestions = QUICK_ACTIVITIES.filter((q) => !inLib.has(q.title.toLowerCase()));

  return (
    <Modal open={open} onClose={onClose} title="Add from the group's stuff">
      <h3 className="mb-2 text-sm font-semibold text-ink-700">Your stuff</h3>
      {library.length > 0 ? (
        <LibraryGrid items={library} existingByTitle={existingByTitle} canRemove={canRemove} onAdd={(l) => add(l)} onRemove={remove} />
      ) : (
        <p className="rounded-xl bg-ink-50 p-4 text-sm text-ink-600">
          Your list is empty. Tap some ideas below (they&apos;ll be saved to <Link href="/me" className="font-medium text-brand-600">your stuff</Link> too).
        </p>
      )}
      <BoardGameDrawer
        games={gamesByUser.get(meId) ?? []}
        existingByTitle={existingByTitle}
        canRemove={canRemove}
        groupSize={groupSize}
        onAdd={(g) => addGame(g)}
        onRemove={remove}
      />

      {friends.map((f) => (
        <div key={f.userId} className="mt-6">
          <h3 className="mb-2 text-sm font-semibold text-ink-700">{f.name}&apos;s stuff</h3>
          <LibraryGrid
            items={f.items}
            existingByTitle={existingByTitle}
            canRemove={canRemove}
            ownerName={f.name}
            onAdd={(l) => add(l, { ownerId: f.userId, ownerName: f.name })}
            onRemove={remove}
          />
          <BoardGameDrawer
            games={gamesByUser.get(f.userId) ?? []}
            ownerName={f.name}
            existingByTitle={existingByTitle}
            canRemove={canRemove}
            groupSize={groupSize}
            onAdd={(g) => addGame(g, f.userId, f.name)}
            onRemove={remove}
          />
        </div>
      ))}
      {friends.length === 0 && data.participants.length > 1 && (
        <p className="mt-4 text-xs text-ink-500">Friends&apos; saved activities show up here once they add some on their profile.</p>
      )}

      <h3 className="mb-2 mt-6 text-sm font-semibold text-ink-700">Quick ideas</h3>
      <div className="flex flex-wrap gap-2">
        {suggestions.map((q) => {
          const opt = existingByTitle.get(q.title.toLowerCase());
          const removable = Boolean(opt && canRemove(opt));
          return (
            <Chip
              key={q.title}
              active={Boolean(opt)}
              disabled={Boolean(opt) && !removable}
              onClick={() => (opt ? (removable && remove(opt)) : add(q, { saveToLibrary: true }))}
              className="disabled:opacity-50"
            >
              {q.emoji} {q.title}
            </Chip>
          );
        })}
      </div>
    </Modal>
  );
}

function BoardGameDrawer({
  games,
  ownerName,
  existingByTitle,
  canRemove,
  groupSize,
  onAdd,
  onRemove,
}: {
  games: BoardGameDTO[];
  ownerName?: string;
  existingByTitle: Map<string, OptionDTO>;
  canRemove: (opt: OptionDTO) => boolean;
  groupSize: number;
  onAdd: (g: BoardGameDTO) => void;
  onRemove: (opt: OptionDTO) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [fitsOnly, setFitsOnly] = useState(false);

  if (!games.length) return null;

  const fits = (g: BoardGameDTO) =>
    groupSize > 1 && g.minPlayers != null && g.maxPlayers != null && groupSize >= g.minPlayers && groupSize <= g.maxPlayers;

  const term = q.trim().toLowerCase();
  const shown = games.filter((g) => (!term || g.title.toLowerCase().includes(term)) && (!fitsOnly || fits(g)));

  return (
    <div className="mt-2 rounded-xl bg-ink-50/80 ring-1 ring-ink-200/70">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm font-medium text-ink-800 hover:text-ink-950"
      >
        <span className="flex items-center gap-2">
          <span>🎲</span>
          <span>
            {ownerName ? `${ownerName}'s board games` : "Your board games"} ({games.length})
          </span>
        </span>
        {open ? <ChevronUp className="size-4 text-ink-400" /> : <ChevronDown className="size-4 text-ink-400" />}
      </button>
      {open && (
        <div className="border-t border-ink-200/60 p-2.5">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            {games.length > 5 && (
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search games…" className="h-8 flex-1 text-xs" />
            )}
            {groupSize > 1 && (
              <Chip active={fitsOnly} onClick={() => setFitsOnly((f) => !f)} className="h-7 px-2.5 text-xs">
                Fits {groupSize}p
              </Chip>
            )}
          </div>
          {shown.length === 0 ? (
            <p className="py-2 text-center text-xs text-ink-500">No games match.</p>
          ) : (
            <div className="grid max-h-60 gap-1.5 overflow-y-auto sm:grid-cols-2">
              {shown.map((g) => {
                const opt = existingByTitle.get(g.title.toLowerCase());
                const removable = Boolean(opt && canRemove(opt));
                const players = formatPlayers(g.minPlayers, g.maxPlayers);
                return (
                  <button
                    key={g.id}
                    type="button"
                    disabled={Boolean(opt) && !removable}
                    onClick={() => (opt ? (removable && onRemove(opt)) : onAdd(g))}
                    title={opt ? (removable ? "Click to remove from hangout" : `Added by ${opt.addedByName ?? "a friend"}`) : undefined}
                    className={clsx(
                      "group/item flex items-center gap-2.5 rounded-lg p-2 text-left ring-1 transition",
                      opt
                        ? removable
                          ? "bg-emerald-50 ring-emerald-200 hover:bg-red-50 hover:ring-red-200"
                          : "bg-emerald-50 ring-emerald-200"
                        : "bg-white ring-ink-200 hover:bg-brand-50/50 hover:ring-brand-300",
                    )}
                  >
                    {g.thumbnailUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={g.thumbnailUrl} alt="" loading="lazy" className="size-9 shrink-0 rounded-md object-cover bg-ink-100" />
                    ) : (
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-ink-50 text-base">🎲</span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-semibold text-ink-900">{g.title}</span>
                      <span className="flex flex-wrap items-center gap-1.5 text-[11px] text-ink-500">
                        {players && (
                          <span className="inline-flex items-center gap-0.5">
                            <Users className="size-2.5" /> {players}
                          </span>
                        )}
                        {g.playingTime && (
                          <span className="inline-flex items-center gap-0.5">
                            <Clock className="size-2.5" /> {g.playingTime}m
                          </span>
                        )}
                        {fits(g) && <Badge tone="green" className="px-1.5 py-0 text-[10px]">Fits {groupSize}p</Badge>}
                      </span>
                    </span>
                    {opt && (
                      removable ? (
                        <span className="text-[11px] font-semibold">
                          <span className="text-emerald-700 group-hover/item:hidden">✓</span>
                          <span className="hidden text-red-600 group-hover/item:inline">×</span>
                        </span>
                      ) : (
                        <span className="text-[11px] font-semibold text-emerald-700">✓</span>
                      )
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function LibraryGrid({
  items,
  existingByTitle,
  canRemove,
  ownerName,
  onAdd,
  onRemove,
}: {
  items: LibraryItemDTO[];
  existingByTitle: Map<string, OptionDTO>;
  canRemove: (opt: OptionDTO) => boolean;
  ownerName?: string;
  onAdd: (item: LibraryItemDTO) => void;
  onRemove: (opt: OptionDTO) => void;
}) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {items.map((l) => {
        const opt = existingByTitle.get(l.title.toLowerCase());
        const removable = Boolean(opt && canRemove(opt));
        return (
          <button
            key={l.id}
            type="button"
            disabled={Boolean(opt) && !removable}
            onClick={() => (opt ? (removable && onRemove(opt)) : onAdd(l))}
            title={opt ? (removable ? "Click to remove from hangout" : `Added by ${opt.addedByName ?? "a friend"}`) : undefined}
            className={clsx(
              "group/item flex items-center gap-3 rounded-xl p-3 text-left ring-1 transition",
              opt
                ? removable
                  ? "bg-emerald-50 ring-emerald-200 hover:bg-red-50 hover:ring-red-200"
                  : "bg-emerald-50 ring-emerald-200"
                : "bg-white ring-ink-200 hover:bg-brand-50/50 hover:ring-brand-300",
            )}
          >
            <span className="text-2xl">{l.emoji || "✨"}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{l.title}</span>
              <span className="text-xs text-ink-500">
                {l.kind === "own" ? `🎒 ${ownerName ? `${ownerName} can` : "I can"} bring it` : `❤️ ${ownerName ? `${ownerName} loves` : "I love"} this`}
              </span>
            </span>
            {opt && (
              removable ? (
                <span className="shrink-0 text-xs font-semibold">
                  <span className="text-emerald-700 group-hover/item:hidden">Added ✓</span>
                  <span className="hidden text-red-600 group-hover/item:inline">Remove ×</span>
                </span>
              ) : (
                <span className="shrink-0 text-xs font-semibold text-emerald-700">Added ✓</span>
              )
            )}
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// From scraped events
// ---------------------------------------------------------------------------

export function AddEventsModal({ open, onClose, data, actions }: ModalProps) {
  const h = data.hangout;
  const toast = useToast();
  const { data: ev, isLoading } = useSWR<{ events: EventDTO[] }>(
    open ? `/api/events?from=${h.startDate}&to=${h.endDate}&limit=500` : null,
    fetcher,
  );
  const [q, setQ] = useState("");
  const [day, setDay] = useState<string | null>(null);
  const [cat, setCat] = useState<CategoryKey | null>(null);
  const [freeOnly, setFreeOnly] = useState(false);
  const [view, setView] = useState<"list" | "map">("list");
  const meId = data.me!.id;
  const isHost = data.me!.isHost;
  const optionByEventId = useMemo(() => {
    const map = new Map<string, OptionDTO>();
    for (const o of data.options) if (o.eventId) map.set(o.eventId, o);
    return map;
  }, [data.options]);
  const added = useMemo(() => new Set(optionByEventId.keys()), [optionByEventId]);
  const removable = useMemo(
    () => new Set([...optionByEventId.entries()].filter(([, o]) => o.addedBy === meId || isHost).map(([k]) => k)),
    [optionByEventId, meId, isHost],
  );
  const days = dateRange(h.startDate, h.endDate);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (ev?.events ?? []).filter(
      (e) =>
        (!day || e.date === day) &&
        (!cat || e.category === cat) &&
        (!freeOnly || e.isFree || e.priceMin === 0) &&
        (!term || `${e.title} ${e.venue ?? ""} ${e.neighborhood ?? ""}`.toLowerCase().includes(term)),
    );
  }, [ev, q, day, cat, freeOnly]);

  const cats = useMemo(() => {
    const present = new Set((ev?.events ?? []).map((e) => e.category));
    return (Object.keys(CATEGORIES) as CategoryKey[]).filter((c) => present.has(c));
  }, [ev]);

  const add = (e: EventDTO) => {
    actions.addOption({
      type: "event",
      title: e.title,
      emoji: categoryEmoji(e.category),
      description: e.description,
      url: e.url,
      imageUrl: e.imageUrl,
      location: [e.venue, e.neighborhood ?? e.city].filter(Boolean).join(" · ") || e.address,
      priceText: formatPrice(e),
      isFree: e.isFree ?? (e.priceMin === 0 ? true : null),
      date: e.date,
      startTime: e.startTime,
      endTime: e.endTime,
      eventId: e.id,
    });
    toast("Added to the hangout");
  };

  const remove = (e: EventDTO) => {
    const opt = optionByEventId.get(e.id);
    if (!opt || (opt.addedBy !== meId && !isHost)) return;
    actions.removeOption(opt);
    toast("Removed from hangout");
  };

  return (
    <Modal open={open} onClose={onClose} title="Events during this hangout" wide>
      <div className="sticky -top-4 z-10 -mx-5 -mt-4 space-y-2 bg-white px-5 pb-3 pt-4">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-400" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search concerts, fairs, venues…" className="pl-9" />
          </div>
          <div className="flex shrink-0 rounded-full bg-ink-100 p-1">
            <button
              type="button"
              onClick={() => setView("list")}
              className={clsx(
                "flex h-9 items-center gap-1 rounded-full px-3 text-xs font-medium transition",
                view === "list" ? "bg-white text-ink-900 shadow-xs" : "text-ink-500",
              )}
            >
              <LayoutGrid className="size-3.5" /> List
            </button>
            <button
              type="button"
              onClick={() => setView("map")}
              className={clsx(
                "flex h-9 items-center gap-1 rounded-full px-3 text-xs font-medium transition",
                view === "map" ? "bg-white text-ink-900 shadow-xs" : "text-ink-500",
              )}
            >
              <MapIcon className="size-3.5" /> Map
            </button>
          </div>
        </div>
        <div className="no-scrollbar fade-x -mx-5 flex gap-2 overflow-x-auto px-5">
          <Chip active={!day} onClick={() => setDay(null)} className="h-8 text-xs">All days</Chip>
          {days.map((d) => (
            <Chip key={d} active={day === d} onClick={() => setDay(d)} className="h-8 text-xs">
              {formatDate(d)}
            </Chip>
          ))}
          <Chip active={freeOnly} onClick={() => setFreeOnly((f) => !f)} className="h-8 text-xs">
            Free
          </Chip>
        </div>
        {cats.length > 1 && (
          <div className="flex flex-wrap gap-2">
            {cats.map((c) => (
              <Chip key={c} active={cat === c} onClick={() => setCat(cat === c ? null : c)} className="h-8 text-xs">
                {CATEGORIES[c].emoji} {CATEGORIES[c].label}
              </Chip>
            ))}
          </div>
        )}
      </div>

      {isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-ink-100 sm:h-64" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <p className="py-10 text-center text-sm text-ink-500">
          {(ev?.events.length ?? 0) === 0
            ? "No events loaded for these dates yet. Event listings refresh daily."
            : "Nothing matches those filters."}
        </p>
      ) : view === "map" ? (
        <EventMap events={filtered.slice(0, 200)} onAdd={add} onRemove={remove} addedIds={added} removableIds={removable} className="h-[420px]" />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {filtered.slice(0, 120).map((e) => (
            <EventCard
              key={e.id}
              event={e}
              onAdd={add}
              onRemove={removable.has(e.id) ? remove : undefined}
              added={added.has(e.id)}
            />
          ))}
        </div>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Paste a link / custom idea
// ---------------------------------------------------------------------------

const EMPTY = {
  url: "",
  title: "",
  emoji: "",
  description: "",
  location: "",
  date: "",
  startTime: "",
  endTime: "",
  priceText: "",
  imageUrl: "",
};

export function AddLinkModal({
  open,
  onClose,
  data,
  actions,
  defaultModule = "activities",
}: ModalProps & { defaultModule?: HangoutModule }) {
  const toast = useToast();
  const [form, setForm] = useState(EMPTY);
  const [fetching, setFetching] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const set = (k: keyof typeof EMPTY, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const days = dateRange(data.hangout.startDate, data.hangout.endDate);

  const copy =
    defaultModule === "dining"
      ? {
          modalTitle: "Add a restaurant link or spot",
          linkHint: "Google Maps link, restaurant website, Yelp, Resy, or Instagram… paste a URL and we'll pull what we can.",
          linkPlaceholder: "https://maps.app.goo.gl/… or restaurant website",
          titleLabel: "Restaurant name",
          titlePlaceholder: "Pineapple King Bakery, Nopa, Tartine…",
          whereLabel: "Neighborhood or address (optional)",
          wherePlaceholder: "Inner Sunset, 1915 Irving St",
          pricePlaceholder: "$, $$, $$$, or ~$35/person",
          notesPlaceholder: "Cuisine, must-order dishes, reservation notes…",
          defaultEmoji: "🍽️",
        }
      : defaultModule === "movies"
        ? {
            modalTitle: "Add a movie link or screening",
            linkHint: "Regal, AMC, Cinemark, Alamo Drafthouse, Roxie, or Letterboxd… paste a URL and we'll pull what we can.",
            linkPlaceholder: "https://www.regmovies.com/movies/… or amctheatres.com/…",
            titleLabel: "Movie title",
            titlePlaceholder: "The Hunger Games: Sunrise on the Reaping",
            whereLabel: "Theater (optional)",
            wherePlaceholder: "AMC Metreon 16, Regal Stonestown, Roxie…",
            pricePlaceholder: "$18, IMAX $24, AMC A-List…",
            notesPlaceholder: "Format (IMAX, 35mm), showtime notes, trailer vibe…",
            defaultEmoji: "🎬",
          }
        : {
            modalTitle: "Add a link or idea",
            linkHint: "Instagram post, Eventbrite, Partiful, a venue… paste a URL and we'll pull what we can.",
            linkPlaceholder: "https://instagram.com/p/…",
            titleLabel: "What is it?",
            titlePlaceholder: "Taco popup at Dolores",
            whereLabel: "Where (optional)",
            wherePlaceholder: "Dolores Park, 19th & Dolores",
            pricePlaceholder: "Free, $15, $20–40…",
            notesPlaceholder: "Anything friends should know…",
            defaultEmoji: "",
          };

  const unfurl = async (targetUrl?: string) => {
    const raw = (targetUrl ?? form.url).trim();
    if (!raw) return;
    setFetching(true);
    setNote(null);
    try {
      const r = await api<Partial<UnfurlResult> & { error?: string; note?: string }>("POST", "/api/unfurl", { url: raw });
      if (r.error) setNote(r.error);
      else if (r.note) setNote(r.note);
      setForm((f) => ({
        ...f,
        title: r.title ?? f.title,
        description: r.description ?? f.description,
        imageUrl: r.imageUrl ?? f.imageUrl,
        location: r.location ?? f.location,
        date: r.date ?? f.date,
        startTime: r.startTime ?? f.startTime,
        endTime: r.endTime ?? f.endTime,
        priceText: r.priceText ?? f.priceText,
      }));
      if (!r.error && !r.note && !r.title) setNote("Couldn't find a title on that page—fill in the details below.");
    } catch (err) {
      setNote((err as Error).message);
    } finally {
      setFetching(false);
    }
  };

  const save = () => {
    const free = /^free$/i.test(form.priceText.trim());
    const fallbackEmoji = copy.defaultEmoji || (form.url ? "🔗" : "💡");
    const optType =
      defaultModule === "dining"
        ? "restaurant"
        : defaultModule === "movies"
          ? "movie"
          : form.url
            ? "link"
            : "custom";
    actions.addOption({
      type: optType,
      module: defaultModule,
      title: form.title.trim(),
      emoji: form.emoji.trim() || fallbackEmoji,
      description: form.description.trim() || null,
      url: form.url.trim() || null,
      imageUrl: form.imageUrl.trim() || null,
      location: form.location.trim() || null,
      priceText: free ? null : form.priceText.trim() || null,
      isFree: free ? true : null,
      date: form.date || null,
      startTime: form.date ? form.startTime || null : null,
      endTime: form.date ? form.endTime || null : null,
    });
    toast("Added to the hangout");
    setForm(EMPTY);
    setNote(null);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={copy.modalTitle}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={!form.title.trim()}>Add to hangout</Button>
        </div>
      }
    >
      <div className="space-y-4">
        <Field label="Link (optional)" hint={copy.linkHint}>
          <div className="flex gap-2">
            <Input
              value={form.url}
              onChange={(e) => set("url", e.target.value)}
              onPaste={(e) => {
                const pasted = e.clipboardData.getData("text").trim();
                if (/^https?:\/\//i.test(pasted) && !form.title.trim()) {
                  set("url", pasted);
                  e.preventDefault();
                  void unfurl(pasted);
                }
              }}
              placeholder={copy.linkPlaceholder}
              inputMode="url"
            />
            <Button variant="secondary" onClick={() => unfurl()} loading={fetching} disabled={!form.url.trim()} className="h-11 shrink-0">
              <Wand2 className="size-4" /> Fetch
            </Button>
          </div>
        </Field>
        {note && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{note}</p>}
        {form.imageUrl && (
          <div className="flex items-center gap-3 rounded-xl bg-ink-50 p-2.5 ring-1 ring-ink-200/70">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={form.imageUrl} alt="" className="size-12 shrink-0 rounded-lg object-cover" />
            <span className="flex-1 truncate text-xs text-ink-600">Preview image loaded</span>
            <button type="button" onClick={() => set("imageUrl", "")} className="text-xs text-ink-400 hover:text-ink-700">
              Remove
            </button>
          </div>
        )}
        <div className="flex gap-2">
          <div>
            <span className="mb-1.5 block text-sm font-medium text-ink-700">Emoji</span>
            <EmojiPicker value={form.emoji} onChange={(e) => set("emoji", e)} fallback={copy.defaultEmoji || (form.url ? "🔗" : "💡")} />
          </div>
          <Field label={copy.titleLabel} className="flex-1">
            <Input value={form.title} onChange={(e) => set("title", e.target.value)} placeholder={copy.titlePlaceholder} maxLength={140} />
          </Field>
        </div>
        <Field label={copy.whereLabel}>
          <Input value={form.location} onChange={(e) => set("location", e.target.value)} placeholder={copy.wherePlaceholder} maxLength={200} />
        </Field>
        <div>
          <span className="mb-1.5 block text-sm font-medium text-ink-700">When (optional)</span>
          <div className="no-scrollbar fade-x flex gap-2 overflow-x-auto">
            <Chip active={!form.date} onClick={() => set("date", "")} className="h-8 text-xs">Anytime</Chip>
            {days.map((d) => (
              <Chip key={d} active={form.date === d} onClick={() => set("date", d)} className="h-8 text-xs">
                {formatDate(d)}
              </Chip>
            ))}
            {form.date && !days.includes(form.date) && (
              <Chip active onClick={() => set("date", "")} className="h-8 text-xs">
                {formatDate(form.date)} ×
              </Chip>
            )}
          </div>
          {form.date && (
            <div className="mt-2 grid grid-cols-2 gap-2">
              <Field label="Starts">
                <Input type="time" value={form.startTime} onChange={(e) => set("startTime", e.target.value)} step={1800} />
              </Field>
              <Field label="Ends">
                <Input type="time" value={form.endTime} onChange={(e) => set("endTime", e.target.value)} step={1800} />
              </Field>
            </div>
          )}
        </div>
        <Field label="Price (optional)">
          <Input value={form.priceText} onChange={(e) => set("priceText", e.target.value)} placeholder={copy.pricePlaceholder} maxLength={60} />
        </Field>
        <Field label="Notes (optional)">
          <Textarea value={form.description} onChange={(e) => set("description", e.target.value)} placeholder={copy.notesPlaceholder} maxLength={1000} />
        </Field>
      </div>
    </Modal>
  );
}
