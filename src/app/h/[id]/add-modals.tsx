"use client";

import clsx from "clsx";
import { Search, Wand2 } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import useSWR from "swr";
import { EventCard } from "@/components/event-card";
import { Button, Chip, Field, Input, Modal, Textarea, useToast } from "@/components/ui";
import { CATEGORIES, categoryEmoji, QUICK_ACTIVITIES, type CategoryKey } from "@/lib/categories";
import { api, fetcher, useMe } from "@/lib/client";
import { dateRange, formatDate } from "@/lib/time";
import { formatPrice, type EventDTO, type HangoutDTO, type LibraryItemDTO, type UnfurlResult } from "@/lib/types";

type ModalProps = { open: boolean; onClose: () => void; data: HangoutDTO; reload: () => void };

async function addOption(hangoutId: string, body: Record<string, unknown>) {
  return api<{ id: string; duplicate?: boolean }>("POST", `/api/hangouts/${hangoutId}/options`, body);
}

// ---------------------------------------------------------------------------
// From my library
// ---------------------------------------------------------------------------

export function AddLibraryModal({ open, onClose, data, reload }: ModalProps) {
  const { library, mutate } = useMe();
  const toast = useToast();
  const existing = new Set(data.options.map((o) => o.title.toLowerCase()));
  const [busy, setBusy] = useState<string | null>(null);
  const meId = data.me!.id;
  const friends = data.groupLibrary.filter((g) => g.userId !== meId);

  const add = async (
    item: { title: string; emoji?: string | null; kind: "own" | "love"; category?: string | null },
    opts: { saveToLibrary?: boolean; ownerId?: string; ownerName?: string } = {},
  ) => {
    setBusy(item.title);
    try {
      if (opts.saveToLibrary) {
        await api("POST", "/api/me/activities", item);
        mutate();
      }
      await addOption(data.hangout.id, {
        type: "library",
        title: item.title,
        emoji: item.emoji ?? null,
        hasGear: item.kind === "own",
        ownerId: opts.ownerId ?? null,
      });
      reload();
      toast(`Added ${item.emoji ?? ""} ${item.title}${opts.ownerName ? ` (${opts.ownerName}'s)` : ""}`);
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };

  const inLib = new Set(library.map((l) => l.title.toLowerCase()));
  const suggestions = QUICK_ACTIVITIES.filter((q) => !inLib.has(q.title.toLowerCase()));

  return (
    <Modal open={open} onClose={onClose} title="Add from the group's stuff">
      <h3 className="mb-2 text-sm font-semibold text-ink-700">Your stuff</h3>
      {library.length > 0 ? (
        <LibraryGrid items={library} existing={existing} busy={busy} onAdd={(l) => add(l)} />
      ) : (
        <p className="rounded-xl bg-ink-50 p-4 text-sm text-ink-600">
          Your list is empty. Tap some ideas below (they&apos;ll be saved to <Link href="/me" className="font-medium text-brand-600">your stuff</Link> too).
        </p>
      )}

      {friends.map((f) => (
        <div key={f.userId} className="mt-6">
          <h3 className="mb-2 text-sm font-semibold text-ink-700">{f.name}&apos;s stuff</h3>
          <LibraryGrid
            items={f.items}
            existing={existing}
            busy={busy}
            ownerName={f.name}
            onAdd={(l) => add(l, { ownerId: f.userId, ownerName: f.name })}
          />
        </div>
      ))}
      {friends.length === 0 && data.participants.length > 1 && (
        <p className="mt-4 text-xs text-ink-500">Friends&apos; saved activities show up here once they add some on their profile.</p>
      )}

      <h3 className="mb-2 mt-6 text-sm font-semibold text-ink-700">Quick ideas</h3>
      <div className="flex flex-wrap gap-2">
        {suggestions.map((q) => (
          <Chip key={q.title} disabled={existing.has(q.title.toLowerCase())} onClick={() => add(q, { saveToLibrary: true })} className="disabled:opacity-40">
            {q.emoji} {q.title}
          </Chip>
        ))}
      </div>
    </Modal>
  );
}

function LibraryGrid({
  items,
  existing,
  busy,
  ownerName,
  onAdd,
}: {
  items: LibraryItemDTO[];
  existing: Set<string>;
  busy: string | null;
  ownerName?: string;
  onAdd: (item: LibraryItemDTO) => void;
}) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {items.map((l) => {
        const added = existing.has(l.title.toLowerCase());
        return (
          <button
            key={l.id}
            disabled={added || busy === l.title}
            onClick={() => onAdd(l)}
            className={clsx(
              "flex items-center gap-3 rounded-xl p-3 text-left ring-1 transition",
              added ? "bg-emerald-50 ring-emerald-200" : "bg-white ring-ink-200 hover:bg-brand-50/50 hover:ring-brand-300",
            )}
          >
            <span className="text-2xl">{l.emoji || "✨"}</span>
            <span className="flex-1">
              <span className="block text-sm font-medium">{l.title}</span>
              <span className="text-xs text-ink-500">
                {l.kind === "own" ? `🎒 ${ownerName ? `${ownerName} can` : "I can"} bring it` : `❤️ ${ownerName ? `${ownerName} loves` : "I love"} this`}
              </span>
            </span>
            <span className="text-xs font-semibold text-emerald-700">{added ? "Added ✓" : ""}</span>
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// From scraped events
// ---------------------------------------------------------------------------

export function AddEventsModal({ open, onClose, data, reload }: ModalProps) {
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
  const added = new Set(data.options.map((o) => o.eventId).filter(Boolean));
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

  const add = async (e: EventDTO) => {
    try {
      await addOption(h.id, {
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
      reload();
      toast("Added to the hangout");
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Events during this hangout" wide>
      <div className="sticky -top-4 z-10 -mx-5 -mt-4 space-y-2 bg-white px-5 pb-3 pt-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-400" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search concerts, fairs, venues…" className="pl-9" />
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
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {filtered.slice(0, 120).map((e) => (
            <EventCard key={e.id} event={e} onAdd={add} added={added.has(e.id)} />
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

export function AddLinkModal({ open, onClose, data, reload }: ModalProps) {
  const toast = useToast();
  const [form, setForm] = useState(EMPTY);
  const [fetching, setFetching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const set = (k: keyof typeof EMPTY, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const days = dateRange(data.hangout.startDate, data.hangout.endDate);

  const unfurl = async () => {
    if (!form.url.trim()) return;
    setFetching(true);
    setNote(null);
    try {
      const r = await api<Partial<UnfurlResult> & { error?: string }>("POST", "/api/unfurl", { url: form.url.trim() });
      if (r.error) setNote(r.error);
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
      if (!r.error && !r.title) setNote("Couldn't find details. Fill them in below.");
    } catch (err) {
      setNote((err as Error).message);
    } finally {
      setFetching(false);
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      const free = /^free$/i.test(form.priceText.trim());
      await addOption(data.hangout.id, {
        type: form.url ? "link" : "custom",
        title: form.title.trim(),
        emoji: form.emoji.trim() || (form.url ? "🔗" : "💡"),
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
      reload();
      toast("Added to the hangout");
      setForm(EMPTY);
      setNote(null);
      onClose();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add a link or idea"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={save} loading={saving} disabled={!form.title.trim()}>Add to hangout</Button>
        </div>
      }
    >
      <div className="space-y-4">
        <Field label="Link (optional)" hint="Instagram post, Eventbrite, Partiful, a restaurant… we'll try to fill in details.">
          <div className="flex gap-2">
            <Input value={form.url} onChange={(e) => set("url", e.target.value)} placeholder="https://instagram.com/p/…" inputMode="url" />
            <Button variant="secondary" onClick={unfurl} loading={fetching} disabled={!form.url.trim()} className="h-11 shrink-0">
              <Wand2 className="size-4" /> Fetch
            </Button>
          </div>
        </Field>
        {note && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{note}</p>}
        <div className="flex gap-2">
          <Field label="Emoji" className="w-20">
            <Input value={form.emoji} onChange={(e) => set("emoji", e.target.value)} placeholder="🌮" maxLength={4} className="text-center" />
          </Field>
          <Field label="What is it?" className="flex-1">
            <Input value={form.title} onChange={(e) => set("title", e.target.value)} placeholder="Taco popup at Dolores" maxLength={140} />
          </Field>
        </div>
        <Field label="Where (optional)">
          <Input value={form.location} onChange={(e) => set("location", e.target.value)} placeholder="Dolores Park, 19th & Dolores" maxLength={200} />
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
          <Input value={form.priceText} onChange={(e) => set("priceText", e.target.value)} placeholder="Free, $15, $20–40…" maxLength={60} />
        </Field>
        <Field label="Notes (optional)">
          <Textarea value={form.description} onChange={(e) => set("description", e.target.value)} maxLength={1000} />
        </Field>
      </div>
    </Modal>
  );
}
