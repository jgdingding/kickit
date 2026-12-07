"use client";

import clsx from "clsx";
import { ArrowRight, Backpack, CalendarDays, Clock, ExternalLink, Link2, MapPin, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button, Card, EmptyState } from "@/components/ui";
import { EventImage } from "@/components/event-card";
import type { RecOutput } from "@/lib/recommend";
import { formatDate, formatTime } from "@/lib/time";
import type { HangoutDTO, OptionDTO } from "@/lib/types";
import { AddEventsModal, AddLibraryModal, AddLinkModal } from "./add-modals";

export type AddOptionInput = {
  type: OptionDTO["type"];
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
};

export type OptionActions = {
  addOption: (input: AddOptionInput) => void;
  removeOption: (option: OptionDTO) => void;
  voteOption: (optionId: string, value: number) => void;
};

const VOTES = [
  { value: 2, emoji: "😍", label: "Love" },
  { value: 1, emoji: "👍", label: "OK" },
  { value: -2, emoji: "🙅", label: "Nope" },
] as const;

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
  const [modal, setModal] = useState<"library" | "events" | "link" | null>(null);
  const meId = data.me!.id;
  const myVotes = data.options.filter((o) => o.votes.some((v) => v.userId === meId)).length;

  // Sort: best-liked first, vetoed last; stable by creation otherwise.
  const sorted = [...data.options].sort((a, b) => {
    const sa = rec.optionScores.get(a.id);
    const sb = rec.optionScores.get(b.id);
    if (!!sa?.vetoed !== !!sb?.vetoed) return sa?.vetoed ? 1 : -1;
    return (sb?.raw ?? 0) - (sa?.raw ?? 0);
  });

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_17rem]">
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          <AddTile icon={<Backpack className="size-5" />} title="Our stuff" sub="Everyone's gear & faves" onClick={() => setModal("library")} />
          <AddTile icon={<CalendarDays className="size-5" />} title="Local events" sub="During these dates" onClick={() => setModal("events")} />
          <AddTile icon={<Link2 className="size-5" />} title="Link or idea" sub="IG post, popup, anything" onClick={() => setModal("link")} />
        </div>

        {sorted.length === 0 ? (
          <EmptyState emoji="💡" title="No ideas yet">
            Add something from your stuff, browse what&apos;s happening, or paste a link. Everyone can vote.
          </EmptyState>
        ) : (
          sorted.map((o) => <OptionCard key={o.id} option={o} data={data} rec={rec} actions={actions} />)
        )}
      </div>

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
        <GroupGear data={data} onOpen={() => setModal("library")} />
      </div>

      <AddLibraryModal open={modal === "library"} onClose={() => setModal(null)} data={data} actions={actions} />
      <AddEventsModal open={modal === "events"} onClose={() => setModal(null)} data={data} actions={actions} />
      <AddLinkModal open={modal === "link"} onClose={() => setModal(null)} data={data} actions={actions} />
    </div>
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
};

function OptionCard({ option: o, data, rec, actions }: { option: OptionDTO; data: HangoutDTO; rec: RecOutput; actions: OptionActions }) {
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
    o.type === "library" ? (o.hasGear ? `🎒 ${owner} has the gear` : `❤️ ${owner}'s favorite`) : TYPE_LABEL[o.type];

  return (
    <Card className={clsx("overflow-hidden transition", score?.vetoed && "opacity-60")}>
      <div className="flex gap-3 p-3 sm:gap-4 sm:p-4">
        <EventImage src={o.imageUrl} emoji={o.emoji ?? "✨"} className="size-16 shrink-0 rounded-xl sm:size-20" />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-500">
                {typeLabel && <span className="font-medium text-ink-600">{typeLabel}</span>}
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
              <button
                onClick={() => {
                  if (!confirm(`Remove "${o.title}"?`)) return;
                  actions.removeOption(o);
                }}
                className="rounded-full p-1.5 text-ink-300 hover:bg-red-50 hover:text-red-600"
                aria-label="Remove"
              >
                <Trash2 className="size-4" />
              </button>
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
