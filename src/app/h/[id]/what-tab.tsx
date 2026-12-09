"use client";

import clsx from "clsx";
import {
  ArrowRight,
  Backpack,
  CalendarDays,
  Clock,
  ExternalLink,
  Film,
  Link2,
  MapPin,
  Pencil,
  Plus,
  Search,
  Star,
  Ticket,
  Trash2,
  Utensils,
} from "lucide-react";
import { useMemo, useState } from "react";
import { EventImage } from "@/components/event-card";
import { Badge, Button, Card, Chip, EmptyState } from "@/components/ui";
import type { OptionMetadata } from "@/db/schema";
import { ALL_MODULES, MEAL_TYPES, MODULE_META, type HangoutModule, type MealType } from "@/lib/modules";
import { findBayAreaTheater } from "@/lib/movies-shared";
import type { RecOutput } from "@/lib/recommend";
import { formatDate, formatTime } from "@/lib/time";
import type { HangoutDTO, OptionDTO } from "@/lib/types";
import { AddEventsModal, AddLibraryModal, AddLinkModal } from "./add-modals";
import { AddDiningModal } from "./dining-modal";
import { AddMovieModal, EditMovieModal, PreferredTheatersModal } from "./movie-modal";

export type AddOptionInput = {
  type: OptionDTO["type"];
  module?: HangoutModule;
  title: string;
  emoji?: string | null;
  description?: string | null;
  url?: string | null;
  imageUrl?: string | null;
  location?: string | null;
  priceText?: string | null;
  isFree?: boolean | null;
  date?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  hasGear?: boolean;
  ownerId?: string | null;
  ownerName?: string | null;
  eventId?: string | null;
  metadata?: OptionMetadata | null;
};

export type UpdateOptionInput = {
  title?: string;
  description?: string | null;
  url?: string | null;
  imageUrl?: string | null;
  location?: string | null;
  date?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  metadata?: OptionMetadata | null;
};

export type OptionActions = {
  addOption: (input: AddOptionInput) => void;
  removeOption: (option: OptionDTO) => void;
  updateOption: (option: OptionDTO, patch: UpdateOptionInput) => void;
  voteOption: (optionId: string, value: number) => void;
  updateTheaters: (theaters: string[]) => void;
  updateMealType: (mealType: MealType | null) => void;
  toggleModule: (mod: HangoutModule) => void;
};

const VOTES = [
  { value: 2, emoji: "😍", label: "Love" },
  { value: 1, emoji: "👍", label: "OK" },
  { value: -2, emoji: "🙅", label: "Nope" },
] as const;

type ActiveModal =
  | null
  | { kind: "library" }
  | { kind: "events" }
  | { kind: "link"; module: HangoutModule }
  | { kind: "movies" }
  | { kind: "edit-movie"; option: OptionDTO }
  | { kind: "theaters" }
  | { kind: "dining"; initialTab: "beli" | "search" | "manual" };

export function WhatTab({
  data,
  rec,
  actions,
  goNext,
}: {
  data: HangoutDTO;
  rec: RecOutput;
  actions: OptionActions;
  goNext: () => void;
}) {
  const [modal, setModal] = useState<ActiveModal>(null);
  const [sectionFilter, setSectionFilter] = useState<"all" | HangoutModule>("all");
  const meId = data.me!.id;
  const isHost = data.me!.isHost;
  const activeModules = data.hangout.modules;
  const isCombined = activeModules.length > 1;
  const myVotes = data.options.filter((o) => o.votes.some((v) => v.userId === meId)).length;

  // Sort: best-liked first, vetoed last; stable by creation otherwise.
  const sortOptions = (list: OptionDTO[]) =>
    [...list].sort((a, b) => {
      const sa = rec.optionScores.get(a.id);
      const sb = rec.optionScores.get(b.id);
      if (!!sa?.vetoed !== !!sb?.vetoed) return sa?.vetoed ? 1 : -1;
      return (sb?.raw ?? 0) - (sa?.raw ?? 0);
    });

  // Group options by their module; if an option's module was turned off, fold it into the first active module so it's never hidden.
  const optionsByModule = useMemo(() => {
    const map = new Map<HangoutModule, OptionDTO[]>();
    for (const m of activeModules) map.set(m, []);
    for (const o of data.options) {
      const target = map.has(o.module) ? o.module : activeModules[0];
      map.get(target)!.push(o);
    }
    return map;
  }, [activeModules, data.options]);

  // If Movies + Dining are combined, find the top movie theater's coordinates for "Near theater" restaurant search!
  const nearSpot = useMemo(() => {
    if (!activeModules.includes("dining") || !activeModules.includes("movies")) return null;
    const movieOpts = sortOptions(optionsByModule.get("movies") ?? []);
    for (const o of movieOpts) {
      if (o.metadata?.lat != null && o.metadata?.lng != null) {
        return { label: o.metadata.theater || o.location || o.title, lat: o.metadata.lat, lng: o.metadata.lng };
      }
      if (o.location) {
        const t = findBayAreaTheater(o.location);
        if (t) return { label: t.name, lat: t.lat, lng: t.lng };
      }
    }
    if (data.hangout.preferredTheaters.length) {
      const t = findBayAreaTheater(data.hangout.preferredTheaters[0]);
      if (t) return { label: t.name, lat: t.lat, lng: t.lng };
    }
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeModules, optionsByModule, data.hangout.preferredTheaters, rec.optionScores]);

  const visibleModules =
    isCombined && sectionFilter !== "all" && activeModules.includes(sectionFilter) ? [sectionFilter] : activeModules;
  const inactiveModules = ALL_MODULES.filter((m) => !activeModules.includes(m));

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_17rem]">
      <div className="space-y-6">
        {/* Module section switcher for combined hangouts */}
        {isCombined && (
          <div className="flex flex-wrap items-center gap-2">
            <Chip active={sectionFilter === "all"} onClick={() => setSectionFilter("all")} className="h-9 text-xs">
              All sections ({data.options.length})
            </Chip>
            {activeModules.map((m) => {
              const meta = MODULE_META[m];
              const count = optionsByModule.get(m)?.length ?? 0;
              return (
                <Chip
                  key={m}
                  active={sectionFilter === m}
                  onClick={() => setSectionFilter(m)}
                  className="h-9 text-xs"
                >
                  <span>{meta.emoji}</span> {meta.sectionTitle} ({count})
                </Chip>
              );
            })}
          </div>
        )}

        {visibleModules.map((mod) => {
          const meta = MODULE_META[mod];
          const items = sortOptions(optionsByModule.get(mod) ?? []);
          return (
            <section key={mod} className="space-y-3">
              {isCombined && (
                <div className="flex items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-lg font-semibold text-ink-900">
                    <span>{meta.emoji}</span> {meta.sectionTitle}
                    <Badge tone="neutral">{items.length}</Badge>
                  </h2>
                </div>
              )}

              {/* Tailored Add tiles per module */}
              {mod === "activities" && (
                <div className="grid grid-cols-3 gap-2 sm:gap-3">
                  <AddTile icon={<Backpack className="size-5" />} title="Our stuff" sub="Everyone's gear & faves" onClick={() => setModal({ kind: "library" })} />
                  <AddTile icon={<CalendarDays className="size-5" />} title="Local events" sub="During these dates" onClick={() => setModal({ kind: "events" })} />
                  <AddTile icon={<Link2 className="size-5" />} title="Link or idea" sub="IG post, popup, anything" onClick={() => setModal({ kind: "link", module: "activities" })} />
                </div>
              )}

              {mod === "movies" && (
                <>
                  <div className="grid grid-cols-2 gap-2 sm:gap-3">
                    <AddTile icon={<Film className="size-5" />} title="Movies & times" sub="In theaters, showtimes, or link" onClick={() => setModal({ kind: "movies" })} />
                    <AddTile
                      icon={<Ticket className="size-5" />}
                      title="Theaters"
                      sub={data.hangout.preferredTheaters.length ? `${data.hangout.preferredTheaters.length} picked` : "Pick preferred spots"}
                      onClick={() => setModal({ kind: "theaters" })}
                    />
                  </div>
                  <PreferredTheatersBar
                    theaters={data.hangout.preferredTheaters}
                    onEdit={() => setModal({ kind: "theaters" })}
                  />
                </>
              )}

              {mod === "dining" && (
                <>
                  <div className="grid grid-cols-3 gap-2 sm:gap-3">
                    <AddTile
                      icon={<Utensils className="size-5" />}
                      title="Group's Beli"
                      sub="Saved spots & overlaps"
                      onClick={() => setModal({ kind: "dining", initialTab: "beli" })}
                    />
                    <AddTile
                      icon={<Search className="size-5" />}
                      title="Search spots"
                      sub={nearSpot ? `Near ${nearSpot.label}` : "Cuisine, rating, area"}
                      onClick={() => setModal({ kind: "dining", initialTab: "search" })}
                    />
                    <AddTile
                      icon={<Link2 className="size-5" />}
                      title="Link or spot"
                      sub="Maps, site, Yelp, idea"
                      onClick={() => setModal({ kind: "link", module: "dining" })}
                    />
                  </div>
                  <MealTimeBar
                    mealType={data.hangout.mealType}
                    onChange={actions.updateMealType}
                  />
                </>
              )}

              {items.length === 0 ? (
                <EmptyState
                  emoji={meta.emoji}
                  title={
                    mod === "movies"
                      ? "No movies or showtimes yet"
                      : mod === "dining"
                        ? "No restaurants yet"
                        : "No ideas yet"
                  }
                >
                  {mod === "movies"
                    ? "Pick preferred Bay Area theaters, browse movies in theaters, or add showtimes for everyone to vote on."
                    : mod === "dining"
                      ? "Pull from the group's Beli lists to spot overlaps, search by cuisine & rating, or drop in a restaurant."
                      : "Add something from your stuff, browse what's happening, or paste a link. Everyone can vote."}
                </EmptyState>
              ) : (
                <div className="space-y-3">
                  {items.map((o) => (
                    <OptionCard
                      key={o.id}
                      option={o}
                      data={data}
                      rec={rec}
                      actions={actions}
                      onEdit={o.module === "movies" ? () => setModal({ kind: "edit-movie", option: o }) : undefined}
                    />
                  ))}
                </div>
              )}
            </section>
          );
        })}

        {/* Host quick-expand: turn a standalone hangout into a combined one anytime */}
        {isHost && inactiveModules.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-dashed border-ink-300 bg-white/60 px-4 py-3 text-sm text-ink-600">
            <span className="font-medium text-ink-700">Want to combine this hangout?</span>
            {inactiveModules.map((m) => {
              const meta = MODULE_META[m];
              return (
                <Button key={m} size="sm" variant="secondary" onClick={() => actions.toggleModule(m)} className="h-8 text-xs">
                  <Plus className="size-3.5" /> Add {meta.emoji} {meta.label}
                </Button>
              );
            })}
          </div>
        )}
      </div>

      {/* Right sidebar */}
      <div className="space-y-4 lg:sticky lg:top-32 lg:self-start">
        <Card className="p-5">
          <h3 className="font-semibold">How voting works</h3>
          <ul className="mt-2 space-y-1.5 text-sm text-ink-600">
            <li>😍 <b>Love</b>: I&apos;m really in</li>
            <li>👍 <b>OK</b>: happy to go along</li>
            <li>🙅 <b>Nope</b>: I&apos;d rather not (if most people say nope, it&apos;s out)</li>
          </ul>
          <p className="mt-3 text-sm text-ink-500">
            You&apos;ve voted on {myVotes} of {data.options.length}.
          </p>
          {data.options.length > 0 && (
            <Button className="mt-4 w-full" variant="secondary" onClick={goNext}>
              See the plan <ArrowRight className="size-4" />
            </Button>
          )}
        </Card>
        {activeModules.includes("activities") && (
          <GroupGear data={data} onOpen={() => setModal({ kind: "library" })} />
        )}
        {activeModules.includes("dining") && (
          <GroupBeliSummary data={data} onOpen={() => setModal({ kind: "dining", initialTab: "beli" })} />
        )}
      </div>

      <AddLibraryModal open={modal?.kind === "library"} onClose={() => setModal(null)} data={data} actions={actions} />
      <AddEventsModal open={modal?.kind === "events"} onClose={() => setModal(null)} data={data} actions={actions} />
      <AddLinkModal
        key={modal?.kind === "link" ? modal.module : "link-closed"}
        open={modal?.kind === "link"}
        onClose={() => setModal(null)}
        data={data}
        actions={actions}
        defaultModule={modal?.kind === "link" ? modal.module : "activities"}
      />
      <AddMovieModal open={modal?.kind === "movies"} onClose={() => setModal(null)} data={data} actions={actions} />
      {modal?.kind === "edit-movie" && (
        <EditMovieModal
          key={modal.option.id}
          open
          option={modal.option}
          onClose={() => setModal(null)}
          data={data}
          actions={actions}
        />
      )}
      <PreferredTheatersModal
        key={data.hangout.preferredTheaters.join("|")}
        open={modal?.kind === "theaters"}
        onClose={() => setModal(null)}
        selected={data.hangout.preferredTheaters}
        onSave={actions.updateTheaters}
      />
      <AddDiningModal
        key={modal?.kind === "dining" ? modal.initialTab : "closed"}
        open={modal?.kind === "dining"}
        onClose={() => setModal(null)}
        data={data}
        actions={actions}
        initialTab={modal?.kind === "dining" ? modal.initialTab : "beli"}
        nearSpot={nearSpot}
      />
    </div>
  );
}

function MealTimeBar({
  mealType,
  onChange,
}: {
  mealType: MealType | null;
  onChange: (m: MealType | null) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-white px-3.5 py-2.5 text-xs ring-1 ring-ink-200/70">
      <span className="flex items-center gap-1 font-medium text-ink-600">
        <Clock className="size-3.5 text-brand-600" /> Meal time:
      </span>
      <Chip active={mealType === null} onClick={() => onChange(null)} className="h-7 px-2.5 text-xs">
        Any
      </Chip>
      {MEAL_TYPES.map((m) => (
        <Chip
          key={m.key}
          active={mealType === m.key}
          onClick={() => onChange(m.key)}
          className="h-7 px-2.5 text-xs"
        >
          <span>{m.emoji}</span> {m.label}
        </Chip>
      ))}
    </div>
  );
}

function PreferredTheatersBar({ theaters, onEdit }: { theaters: string[]; onEdit: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-white px-3.5 py-2.5 text-xs ring-1 ring-ink-200/70">
      <span className="flex items-center gap-1 font-medium text-ink-600">
        <MapPin className="size-3.5 text-brand-600" /> Preferred theaters:
      </span>
      {theaters.length === 0 ? (
        <span className="text-ink-400">Any Bay Area theater</span>
      ) : (
        theaters.map((t) => (
          <Badge key={t} tone="neutral">
            {t}
          </Badge>
        ))
      )}
      <button type="button" onClick={onEdit} className="ml-auto font-medium text-brand-600 hover:text-brand-700">
        {theaters.length ? "Edit" : "+ Pick"}
      </button>
    </div>
  );
}

function GroupBeliSummary({ data, onOpen }: { data: HangoutDTO; onOpen: () => void }) {
  const totalSpots = data.groupRestaurants.reduce((sum, g) => sum + g.restaurants.length, 0);
  if (!totalSpots) return null;
  const counts = new Map<string, number>();
  for (const g of data.groupRestaurants) {
    const seenUser = new Set<string>();
    for (const r of g.restaurants) {
      const k = r.name.toLowerCase();
      if (seenUser.has(k)) continue;
      seenUser.add(k);
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
  }
  const overlaps = [...counts.values()].filter((c) => c >= 2).length;
  return (
    <Card className="p-5">
      <h3 className="font-semibold">🍽️ Group&apos;s Beli lists</h3>
      <p className="mt-1 text-sm text-ink-600">
        {totalSpots} saved spot{totalSpots === 1 ? "" : "s"} across {data.groupRestaurants.length}{" "}
        {data.groupRestaurants.length === 1 ? "person" : "people"}
        {overlaps > 0 ? ` · ${overlaps} overlap${overlaps === 1 ? "" : "s"} 🔥` : ""}.
      </p>
      <button onClick={onOpen} className="mt-3 text-sm font-medium text-brand-600 hover:text-brand-700">
        Browse group&apos;s spots →
      </button>
    </Card>
  );
}

function GroupGear({ data, onOpen }: { data: HangoutDTO; onOpen: () => void }) {
  const gamesByUser = new Map(data.groupBoardGames.map((g) => [g.userId, g.games.length]));
  const gear = data.groupLibrary.flatMap((g) =>
    g.items.filter((i) => i.kind === "own").map((i) => ({ ...i, owner: g.name, ownerId: g.userId })),
  );
  const totalGames = data.groupBoardGames.reduce((sum, g) => sum + g.games.length, 0);
  if (!gear.length && !totalGames) return null;
  return (
    <Card className="p-5">
      <h3 className="font-semibold">🎒 Gear in the group</h3>
      <ul className="mt-2 space-y-1.5 text-sm">
        {gear.slice(0, 10).map((g) => {
          const gameCount = /board\s*game/i.test(g.title) ? gamesByUser.get(g.ownerId) : undefined;
          return (
            <li key={g.id} className="flex items-center gap-2">
              <span>{g.emoji || "✨"}</span>
              <span className="flex-1 text-ink-800">
                {g.title}
                {gameCount ? <span className="ml-1 text-xs text-brand-600">({gameCount})</span> : null}
              </span>
              <span className="text-xs text-ink-500">{g.owner}</span>
            </li>
          );
        })}
      </ul>
      <button onClick={onOpen} className="mt-3 text-sm font-medium text-brand-600 hover:text-brand-700">
        {totalGames ? `Browse gear & ${totalGames} games →` : "Add something →"}
      </button>
    </Card>
  );
}

function AddTile({ icon, title, sub, onClick }: { icon: React.ReactNode; title: string; sub: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="flex flex-col items-start gap-2 rounded-2xl bg-white p-3 text-left shadow-card ring-1 ring-ink-200/60 transition hover:-translate-y-0.5 hover:ring-brand-300 active:scale-[0.98] sm:p-4"
    >
      <span className="flex size-9 items-center justify-center rounded-xl bg-brand-100 text-brand-600">{icon}</span>
      <span>
        <span className="block text-sm font-semibold text-ink-900">+ {title}</span>
        <span className="hidden text-xs text-ink-500 sm:block">{sub}</span>
      </span>
    </button>
  );
}

const TYPE_LABEL: Record<OptionDTO["type"], string> = {
  library: "",
  event: "Event",
  link: "Link",
  custom: "Idea",
  movie: "Movie",
  restaurant: "Restaurant",
};

function OptionCard({
  option: o,
  data,
  rec,
  actions,
  onEdit,
}: {
  option: OptionDTO;
  data: HangoutDTO;
  rec: RecOutput;
  actions: OptionActions;
  onEdit?: () => void;
}) {
  const meId = data.me!.id;
  const current = o.votes.find((v) => v.userId === meId)?.value ?? 0;
  const score = rec.optionScores.get(o.id);
  const canRemove = o.addedBy === meId || data.me!.isHost;
  const names = new Map(data.participants.map((p) => [p.userId, p.name]));

  const vote = (value: number) => {
    actions.voteOption(o.id, current === value ? 0 : value);
  };

  const countFor = (v: number) => o.votes.filter((x) => x.value === v).length;
  const votersFor = (v: number) =>
    o.votes
      .filter((x) => x.value === v)
      .map((x) => names.get(x.userId))
      .filter(Boolean)
      .join(", ");

  const owner = o.ownerName ?? o.addedByName ?? "Someone";
  const typeLabel =
    o.type === "library"
      ? o.hasGear
        ? `🎒 ${owner} has the gear`
        : `❤️ ${owner}'s favorite`
      : o.type === "movie" && o.metadata?.format
        ? `🎬 ${o.metadata.format}`
        : o.type === "restaurant" && o.metadata?.cuisine
          ? `🍽️ ${o.metadata.cuisine}`
          : TYPE_LABEL[o.type];

  const ratingBadge =
    o.metadata?.beliScore != null
      ? `Beli ${o.metadata.beliScore}`
      : o.metadata?.rating != null
        ? `★ ${o.metadata.rating}${o.metadata.reviewCount ? ` (${o.metadata.reviewCount.toLocaleString()})` : ""}`
        : null;

  return (
    <Card className={clsx("overflow-hidden transition", score?.vetoed && "opacity-60")}>
      <div className="flex gap-3 p-3 sm:gap-4 sm:p-4">
        <EventImage
          src={o.imageUrl}
          emoji={o.emoji ?? (o.type === "movie" ? "🎬" : o.type === "restaurant" ? "🍽️" : "✨")}
          className={clsx("shrink-0 rounded-xl", o.type === "movie" && o.imageUrl ? "h-24 w-16 sm:h-28 sm:w-20" : "size-16 sm:size-20")}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-500">
                {typeLabel && <span className="font-medium text-ink-600">{typeLabel}</span>}
                {ratingBadge && (
                  <span className="inline-flex items-center gap-0.5 font-semibold text-amber-700">
                    {o.metadata?.beliScore == null && <Star className="size-3 fill-amber-400 text-amber-400" />}
                    {ratingBadge}
                  </span>
                )}
                {o.metadata?.runtimeMin && <span>{o.metadata.runtimeMin} min</span>}
                {(o.type !== "library" || (o.ownerName && o.ownerName !== o.addedByName)) && o.addedByName && (
                  <span>added by {o.addedByName}</span>
                )}
                {score?.vetoed && <span className="font-semibold text-red-600">Vetoed</span>}
              </div>
              <h3 className="mt-0.5 font-semibold leading-snug text-ink-900">
                {o.url ? (
                  <a href={o.url} target="_blank" rel="noreferrer" className="hover:underline">
                    {o.emoji && o.imageUrl ? `${o.emoji} ` : ""}
                    {o.title}
                    <ExternalLink className="ml-1 inline size-3.5 text-ink-400" />
                  </a>
                ) : (
                  o.title
                )}
              </h3>
            </div>
            {canRemove && (
              <div className="flex shrink-0 items-center gap-0.5">
                {onEdit && (
                  <button
                    type="button"
                    onClick={onEdit}
                    className="rounded-full p-1.5 text-ink-300 hover:bg-ink-100 hover:text-ink-700"
                    title="Edit movie / showtime"
                    aria-label="Edit"
                  >
                    <Pencil className="size-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (!confirm(`Remove "${o.title}"?`)) return;
                    actions.removeOption(o);
                  }}
                  className="rounded-full p-1.5 text-ink-300 hover:bg-red-50 hover:text-red-600"
                  aria-label="Remove"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            )}
          </div>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[13px] text-ink-500">
            {o.date && (
              <span className="flex items-center gap-1">
                <Clock className="size-3.5" />
                {formatDate(o.date)}
                {o.startTime && ` · ${formatTime(o.startTime)}`}
                {o.endTime && `–${formatTime(o.endTime)}`}
              </span>
            )}
            {o.location && (
              <span className="flex min-w-0 items-center gap-1">
                <MapPin className="size-3.5 shrink-0" />
                <span className="truncate">{o.location}</span>
              </span>
            )}
            {(o.isFree || o.priceText) && <span className="font-medium text-ink-700">{o.isFree ? "Free" : o.priceText}</span>}
          </div>
          {o.description && o.type !== "event" && <p className="mt-1 line-clamp-2 text-sm text-ink-600">{o.description}</p>}
        </div>
      </div>
      <div className="flex gap-1.5 border-t border-ink-100 bg-ink-50/50 px-3 py-2 sm:px-4">
        {VOTES.map((v) => {
          const n = countFor(v.value);
          return (
            <button
              key={v.value}
              onClick={() => vote(v.value)}
              title={votersFor(v.value) || undefined}
              className={clsx(
                "flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full text-sm font-medium transition active:scale-95 sm:flex-none sm:px-4",
                current === v.value
                  ? v.value === -2
                    ? "bg-ink-800 text-white"
                    : "bg-brand-500 text-white"
                  : "bg-white text-ink-600 ring-1 ring-ink-200 hover:ring-ink-300",
              )}
            >
              <span className="text-base leading-none">{v.emoji}</span>
              <span className="hidden sm:inline">{v.label}</span>
              {n > 0 && <span className={clsx("text-xs", current === v.value ? "text-white/80" : "text-ink-400")}>{n}</span>}
            </button>
          );
        })}
      </div>
    </Card>
  );
}
