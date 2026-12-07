"use client";

import clsx from "clsx";
import { Clock, ExternalLink, MapPin, Plus } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui";
import { categoryEmoji } from "@/lib/categories";
import { formatDate, formatTime } from "@/lib/time";
import { formatPrice, SOURCE_LABELS, type EventDTO } from "@/lib/types";

export function EventImage({ src, emoji, className }: { src: string | null; emoji: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  // The gradient + emoji sit behind the image, so slow, blank or transparent images never look empty.
  return (
    <div
      className={clsx(
        "relative flex items-center justify-center overflow-hidden bg-gradient-to-br from-brand-100 to-amber-100 text-3xl",
        className,
      )}
    >
      <span aria-hidden>{emoji}</span>
      {src && !failed && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          loading="lazy"
          onError={() => setFailed(true)}
          className="absolute inset-0 size-full object-cover"
        />
      )}
    </div>
  );
}

export function EventCard({
  event: e,
  onAdd,
  onRemove,
  added,
  compact,
  showDate = true,
}: {
  event: EventDTO;
  onAdd?: (e: EventDTO) => void;
  onRemove?: (e: EventDTO) => void;
  added?: boolean;
  compact?: boolean;
  showDate?: boolean;
}) {
  const price = formatPrice(e);
  const emoji = categoryEmoji(e.category);
  const place = e.venue ?? e.address;
  return (
    <div
      className={clsx(
        "group relative flex overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-ink-200/60 transition hover:ring-ink-300",
        compact ? "w-72 shrink-0 flex-col" : "flex-row sm:flex-col",
      )}
    >
      <EventImage
        src={e.imageUrl}
        emoji={emoji}
        className={clsx(compact ? "h-36 w-full" : "h-auto w-28 shrink-0 sm:h-40 sm:w-full")}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 p-3.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {price && <Badge tone={price === "Free" ? "green" : "neutral"}>{price}</Badge>}
          {e.neighborhood && <Badge tone="blue">{e.neighborhood}</Badge>}
        </div>
        <a href={e.url} target="_blank" rel="noreferrer" className="line-clamp-2 font-semibold leading-snug text-ink-900 hover:underline">
          {e.title}
        </a>
        <div className="flex flex-col gap-0.5 text-[13px] text-ink-500">
          {(showDate || e.startTime) && (
            <span className="flex items-center gap-1.5">
              <Clock className="size-3.5 shrink-0" />
              {showDate && formatDate(e.date)}
              {showDate && e.startTime && " · "}
              {e.startTime && formatTime(e.startTime)}
              {e.endTime && `–${formatTime(e.endTime)}`}
            </span>
          )}
          {place && (
            <span className="flex items-center gap-1.5 truncate">
              <MapPin className="size-3.5 shrink-0" />
              <span className="truncate">{place}</span>
            </span>
          )}
        </div>
        <div className="mt-auto flex items-center justify-between gap-2 pt-1.5">
          <a
            href={e.url}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1 text-xs text-ink-400 hover:text-ink-700"
          >
            {SOURCE_LABELS[e.source] ?? e.source}
            <ExternalLink className="size-3" />
          </a>
          {onAdd && (
            <button
              type="button"
              onClick={() => (added ? onRemove?.(e) : onAdd(e))}
              disabled={added && !onRemove}
              title={added && onRemove ? "Click to remove from hangout" : undefined}
              className={clsx(
                "group/btn flex h-8 items-center gap-1 rounded-full px-3 text-xs font-semibold transition active:scale-95",
                added
                  ? onRemove
                    ? "bg-emerald-100 text-emerald-800 hover:bg-red-100 hover:text-red-700"
                    : "bg-emerald-100 text-emerald-800"
                  : "bg-ink-900 text-white hover:bg-ink-700",
              )}
            >
              {added ? (
                onRemove ? (
                  <>
                    <span className="group-hover/btn:hidden">Added ✓</span>
                    <span className="hidden group-hover/btn:inline">Remove ×</span>
                  </>
                ) : (
                  "Added ✓"
                )
              ) : (
                <>
                  <Plus className="size-3.5" /> Add
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
