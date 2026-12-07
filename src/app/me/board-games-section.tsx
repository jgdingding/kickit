"use client";

import clsx from "clsx";
import { ChevronDown, ChevronUp, Clock, Download, ExternalLink, Plus, Search, Trash2, Upload, Users } from "lucide-react";
import { useRef, useState } from "react";
import { Badge, Button, Card, Field, Input, Modal, useToast } from "@/components/ui";
import { api } from "@/lib/client";
import type { BoardGameDTO } from "@/lib/types";

export function formatPlayers(min: number | null, max: number | null): string | null {
  if (min && max) return min === max ? `${min}p` : `${min}–${max}p`;
  if (min) return `${min}+p`;
  if (max) return `≤${max}p`;
  return null;
}

export function BoardGamesSection({
  games,
  bggApiEnabled,
  onAddManual,
  onRemove,
  onImported,
  expanded,
  onToggleExpand,
}: {
  games: BoardGameDTO[];
  bggApiEnabled: boolean;
  onAddManual: (game: { title: string; minPlayers?: number | null; maxPlayers?: number | null; playingTime?: number | null }) => void;
  onRemove: (id: string) => void;
  onImported: (games: BoardGameDTO[]) => void;
  expanded: boolean;
  onToggleExpand: () => void;
}) {
  const [importOpen, setImportOpen] = useState(false);
  const [q, setQ] = useState("");
  const [title, setTitle] = useState("");
  const [minP, setMinP] = useState("");
  const [maxP, setMaxP] = useState("");
  const [time, setTime] = useState("");

  const term = q.trim().toLowerCase();
  const filtered = term ? games.filter((g) => g.title.toLowerCase().includes(term)) : games;

  return (
    <Card className="mt-6 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 p-5">
        <button
          type="button"
          onClick={onToggleExpand}
          className="flex flex-1 items-center gap-3 text-left"
        >
          <span className="flex size-10 items-center justify-center rounded-xl bg-brand-100 text-xl">🎲</span>
          <div>
            <h2 className="flex items-center gap-2 font-semibold text-ink-900">
              Board game shelf
              <Badge tone={games.length ? "brand" : "neutral"}>{games.length}</Badge>
            </h2>
            <p className="text-xs text-ink-500">
              Sub-list of your &ldquo;Board games&rdquo; activity. Friends in a hangout can browse and pick specific games.
            </p>
          </div>
          <span className="ml-auto text-ink-400">
            {expanded ? <ChevronUp className="size-5" /> : <ChevronDown className="size-5" />}
          </span>
        </button>
        <Button size="sm" variant="secondary" onClick={() => setImportOpen(true)}>
          <Download className="size-4" /> Import from BGG
        </Button>
      </div>

      {expanded && (
        <div className="border-t border-ink-100 px-5 pb-5 pt-4">
          {/* Quick manual add */}
          <form
            className="flex flex-col gap-2 sm:flex-row sm:items-center"
            onSubmit={(e) => {
              e.preventDefault();
              if (!title.trim()) return;
              onAddManual({
                title: title.trim(),
                minPlayers: minP ? Number(minP) : null,
                maxPlayers: maxP ? Number(maxP) : null,
                playingTime: time ? Number(time) : null,
              });
              setTitle("");
              setMinP("");
              setMaxP("");
              setTime("");
            }}
          >
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Add a board game (e.g. Wingspan, Codenames)"
              maxLength={120}
              className="sm:flex-1"
            />
            <div className="flex gap-2">
              <Input
                value={minP}
                onChange={(e) => setMinP(e.target.value)}
                type="number"
                min={1}
                max={99}
                placeholder="Min"
                className="w-20 px-2.5"
                aria-label="Min players"
              />
              <Input
                value={maxP}
                onChange={(e) => setMaxP(e.target.value)}
                type="number"
                min={1}
                max={99}
                placeholder="Max"
                className="w-20 px-2.5"
                aria-label="Max players"
              />
              <Input
                value={time}
                onChange={(e) => setTime(e.target.value)}
                type="number"
                min={5}
                max={600}
                placeholder="Mins"
                className="w-20 px-2.5"
                aria-label="Playing time (minutes)"
              />
              <Button type="submit" disabled={!title.trim()} className="h-11 shrink-0">
                <Plus className="size-4" /> Add
              </Button>
            </div>
          </form>

          {games.length > 6 && (
            <div className="relative mt-4">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-400" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter your games…" className="h-9 pl-9 text-sm" />
            </div>
          )}

          {filtered.length === 0 ? (
            <p className="mt-4 text-sm text-ink-500">
              {games.length === 0
                ? "No games on your shelf yet. Add one above or import your BoardGameGeek collection."
                : "No games match that filter."}
            </p>
          ) : (
            <ul className="mt-3 max-h-96 divide-y divide-ink-100 overflow-y-auto">
              {filtered.map((g) => {
                const players = formatPlayers(g.minPlayers, g.maxPlayers);
                return (
                  <li key={g.id} className="group flex items-center gap-3 py-2">
                    {g.thumbnailUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={g.thumbnailUrl} alt="" loading="lazy" className="size-9 shrink-0 rounded-lg object-cover bg-ink-100" />
                    ) : (
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-ink-50 text-base">🎲</span>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        {g.url ? (
                          <a href={g.url} target="_blank" rel="noreferrer" className="truncate text-sm font-medium text-ink-900 hover:underline">
                            {g.title}
                            <ExternalLink className="ml-1 inline size-3 text-ink-400" />
                          </a>
                        ) : (
                          <span className="truncate text-sm font-medium text-ink-900">{g.title}</span>
                        )}
                        {g.year && <span className="text-xs text-ink-400">({g.year})</span>}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-ink-500">
                        {players && (
                          <span className="inline-flex items-center gap-0.5">
                            <Users className="size-3" /> {players}
                          </span>
                        )}
                        {g.playingTime && (
                          <span className="inline-flex items-center gap-0.5">
                            <Clock className="size-3" /> {g.playingTime}m
                          </span>
                        )}
                        {g.rating && <span>★ {g.rating}</span>}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemove(g.id)}
                      className="rounded-full p-1.5 text-ink-400 opacity-100 hover:bg-red-50 hover:text-red-600 sm:opacity-0 sm:group-hover:opacity-100"
                      aria-label={`Remove ${g.title}`}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      <BggImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        bggApiEnabled={bggApiEnabled}
        onImported={(list) => {
          onImported(list);
          if (!expanded) onToggleExpand();
        }}
      />
    </Card>
  );
}

function BggImportModal({
  open,
  onClose,
  bggApiEnabled,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  bggApiEnabled: boolean;
  onImported: (games: BoardGameDTO[]) => void;
}) {
  const toast = useToast();
  const [tab, setTab] = useState<"collection" | "geeklist" | "csv">(bggApiEnabled ? "collection" : "csv");
  const [username, setUsername] = useState("");
  const [geeklist, setGeeklist] = useState("");
  const [csvText, setCsvText] = useState("");
  const [ownedOnly, setOwnedOnly] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const runImport = async () => {
    setBusy(true);
    setError(null);
    try {
      const payload =
        tab === "collection"
          ? { mode: "collection", username: username.trim(), ownedOnly }
          : tab === "geeklist"
            ? { mode: "geeklist", geeklist: geeklist.trim() }
            : { mode: "csv", csv: csvText, ownedOnly };
      const res = await api<{ imported: number; games: BoardGameDTO[] }>("POST", "/api/me/board-games/import", payload);
      onImported(res.games);
      toast(`Imported ${res.imported} board game${res.imported === 1 ? "" : "s"} 🎲`);
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const canSubmit =
    (tab === "collection" && Boolean(username.trim())) ||
    (tab === "geeklist" && Boolean(geeklist.trim())) ||
    (tab === "csv" && Boolean(csvText.trim()));

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Import from BoardGameGeek"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={runImport} loading={busy} disabled={!canSubmit}>
            Import games
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex rounded-full bg-ink-100 p-1">
          {(
            [
              ["collection", "BGG user"],
              ["geeklist", "GeekList"],
              ["csv", "BGG CSV"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => {
                setTab(k);
                setError(null);
              }}
              className={clsx(
                "h-9 flex-1 rounded-full text-sm font-medium transition",
                tab === k ? "bg-white text-ink-900 shadow-sm" : "text-ink-500 hover:text-ink-800",
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {!bggApiEnabled && tab !== "csv" && (
          <p className="rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
            Live BGG sync needs a free <code className="rounded bg-amber-100 px-1">BGG_API_TOKEN</code> on the server.
            Until it&apos;s set, use the <b>BGG CSV</b> tab—it works right away.
          </p>
        )}

        {tab === "collection" && (
          <>
            <Field label="BoardGameGeek username" hint="Imports standalone games from your public BGG collection.">
              <Input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="e.g. justin_bg" autoFocus />
            </Field>
            <label className="flex items-center gap-2 text-sm text-ink-700">
              <input type="checkbox" checked={ownedOnly} onChange={(e) => setOwnedOnly(e.target.checked)} className="size-4 accent-brand-500" />
              Only games marked &ldquo;Own&rdquo;
            </label>
          </>
        )}

        {tab === "geeklist" && (
          <Field label="GeekList URL or ID" hint="e.g. https://boardgamegeek.com/geeklist/123456 or just 123456">
            <Input value={geeklist} onChange={(e) => setGeeklist(e.target.value)} placeholder="https://boardgamegeek.com/geeklist/…" autoFocus />
          </Field>
        )}

        {tab === "csv" && (
          <div className="space-y-3">
            <p className="text-sm text-ink-600">
              On BoardGameGeek, open <b>My Collection</b> → click the download icon (<b>Download → CSV</b>) and upload the file here.
            </p>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setCsvText(await file.text());
                setError(null);
              }}
            />
            <Button type="button" variant="secondary" className="w-full" onClick={() => fileRef.current?.click()}>
              <Upload className="size-4" /> {csvText ? "CSV loaded ✓ (choose another)" : "Choose BGG CSV file"}
            </Button>
            <Field label="Or paste CSV text">
              <textarea
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                rows={4}
                placeholder="objectname,objectid,minplayers,maxplayers,playingtime,own&#10;Catan,13,3,4,90,1"
                className="w-full rounded-xl bg-white p-3 font-mono text-xs text-ink-900 ring-1 ring-ink-200 placeholder:text-ink-400 focus:outline-none focus:ring-2 focus:ring-brand-400"
              />
            </Field>
            <label className="flex items-center gap-2 text-sm text-ink-700">
              <input type="checkbox" checked={ownedOnly} onChange={(e) => setOwnedOnly(e.target.checked)} className="size-4 accent-brand-500" />
              Only rows marked &ldquo;own = 1&rdquo; (if the CSV has an own column)
            </label>
          </div>
        )}

        {error && <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{error}</p>}
      </div>
    </Modal>
  );
}
