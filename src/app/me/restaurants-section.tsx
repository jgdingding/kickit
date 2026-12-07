"use client";

import clsx from "clsx";
import { ChevronDown, ChevronUp, Download, ExternalLink, MapPin, Plus, Search, Star, Trash2, Upload } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Badge, Button, Card, Chip, Field, Input, Modal, Select, useToast } from "@/components/ui";
import { api } from "@/lib/client";
import {
  inspectRestaurantCsv,
  parseRestaurantCsv,
  type RestaurantCsvMapping,
} from "@/lib/restaurants-shared";
import type { UserRestaurantDTO } from "@/lib/types";

export function RestaurantsSection({
  restaurants,
  onAddManual,
  onRemove,
  onImported,
  expanded,
  onToggleExpand,
}: {
  restaurants: UserRestaurantDTO[];
  onAddManual: (r: {
    name: string;
    cuisine?: string | null;
    neighborhood?: string | null;
    priceTier?: "$" | "$$" | "$$$" | "$$$$" | null;
    rating?: number | null;
    listType: "been" | "want_to_try";
  }) => void;
  onRemove: (id: string) => void;
  onImported: (list: UserRestaurantDTO[]) => void;
  expanded: boolean;
  onToggleExpand: () => void;
}) {
  const [importOpen, setImportOpen] = useState(false);
  const [filterList, setFilterList] = useState<"all" | "want_to_try" | "been">("all");
  const [q, setQ] = useState("");
  const [name, setName] = useState("");
  const [cuisine, setCuisine] = useState("");
  const [neighborhood, setNeighborhood] = useState("");
  const [rating, setRating] = useState("");
  const [listType, setListType] = useState<"been" | "want_to_try">("want_to_try");

  const wantCount = restaurants.filter((r) => r.listType === "want_to_try").length;
  const beenCount = restaurants.filter((r) => r.listType === "been").length;

  const term = q.trim().toLowerCase();
  const filtered = restaurants.filter((r) => {
    if (filterList !== "all" && r.listType !== filterList) return false;
    if (!term) return true;
    return [r.name, r.cuisine, r.neighborhood, r.city, r.notes].some((s) => s?.toLowerCase().includes(term));
  });

  return (
    <Card className="mt-6 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 p-5">
        <button type="button" onClick={onToggleExpand} className="flex flex-1 items-center gap-3 text-left">
          <span className="flex size-10 items-center justify-center rounded-xl bg-brand-100 text-xl">🍽️</span>
          <div>
            <h2 className="flex items-center gap-2 font-semibold text-ink-900">
              Dining &amp; Beli list
              <Badge tone={restaurants.length ? "brand" : "neutral"}>{restaurants.length}</Badge>
            </h2>
            <p className="text-xs text-ink-500">
              Import your Beli CSV or save spots you&apos;ve ranked &amp; want to try. Friends in a dining hangout see overlaps automatically.
            </p>
          </div>
          <span className="ml-auto text-ink-400">
            {expanded ? <ChevronUp className="size-5" /> : <ChevronDown className="size-5" />}
          </span>
        </button>
        <Button size="sm" variant="secondary" onClick={() => setImportOpen(true)}>
          <Download className="size-4" /> Import Beli CSV
        </Button>
      </div>

      {expanded && (
        <div className="border-t border-ink-100 px-5 pb-5 pt-4">
          {/* Quick manual add */}
          <form
            className="grid gap-2 sm:grid-cols-[1.4fr_1fr_1fr_auto_auto_auto]"
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) return;
              const num = rating.trim() ? Number.parseFloat(rating.trim()) : null;
              onAddManual({
                name: name.trim(),
                cuisine: cuisine.trim() || null,
                neighborhood: neighborhood.trim() || null,
                rating: num != null && Number.isFinite(num) && num >= 0 && num <= 10 ? Math.round(num * 10) / 10 : null,
                listType,
              });
              setName("");
              setCuisine("");
              setNeighborhood("");
              setRating("");
            }}
          >
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Restaurant (e.g. Nopa, Tartine)"
              maxLength={140}
            />
            <Input
              value={cuisine}
              onChange={(e) => setCuisine(e.target.value)}
              placeholder="Cuisine"
              maxLength={80}
            />
            <Input
              value={neighborhood}
              onChange={(e) => setNeighborhood(e.target.value)}
              placeholder="Neighborhood"
              maxLength={80}
            />
            <Input
              value={rating}
              onChange={(e) => setRating(e.target.value)}
              type="number"
              step="0.1"
              min={0}
              max={10}
              placeholder="Score"
              className="w-20 px-2.5"
              aria-label="Beli score (0-10)"
            />
            <Select
              value={listType}
              onChange={(e) => setListType(e.target.value as "been" | "want_to_try")}
              className="w-32 text-sm"
              aria-label="List type"
            >
              <option value="want_to_try">Want to try</option>
              <option value="been">Been</option>
            </Select>
            <Button type="submit" disabled={!name.trim()} className="h-11 shrink-0">
              <Plus className="size-4" /> Add
            </Button>
          </form>

          {restaurants.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Chip active={filterList === "all"} onClick={() => setFilterList("all")} className="h-8 text-xs">
                All ({restaurants.length})
              </Chip>
              <Chip active={filterList === "want_to_try"} onClick={() => setFilterList("want_to_try")} className="h-8 text-xs">
                🔖 Want to try ({wantCount})
              </Chip>
              <Chip active={filterList === "been"} onClick={() => setFilterList("been")} className="h-8 text-xs">
                ✓ Been ({beenCount})
              </Chip>
              {restaurants.length > 5 && (
                <div className="relative ml-auto min-w-[180px] flex-1 sm:max-w-xs">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-ink-400" />
                  <Input
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder="Filter spots…"
                    className="h-8 pl-8 text-xs"
                  />
                </div>
              )}
            </div>
          )}

          {filtered.length === 0 ? (
            <p className="mt-4 text-sm text-ink-500">
              {restaurants.length === 0
                ? "No saved restaurants yet. Add a favorite above or upload a Beli CSV export."
                : "No restaurants match that filter."}
            </p>
          ) : (
            <ul className="mt-3 max-h-96 divide-y divide-ink-100 overflow-y-auto">
              {filtered.map((r) => (
                <li key={r.id} className="group flex items-center gap-3 py-2.5">
                  <span
                    className={clsx(
                      "flex size-9 shrink-0 items-center justify-center rounded-lg text-sm font-semibold",
                      r.rating != null ? "bg-brand-50 text-brand-700" : "bg-ink-50 text-base",
                    )}
                  >
                    {r.rating != null ? r.rating.toFixed(1) : r.listType === "want_to_try" ? "🔖" : "🍽️"}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {r.url ? (
                        <a href={r.url} target="_blank" rel="noreferrer" className="truncate text-sm font-medium text-ink-900 hover:underline">
                          {r.name}
                          <ExternalLink className="ml-1 inline size-3 text-ink-400" />
                        </a>
                      ) : (
                        <span className="truncate text-sm font-medium text-ink-900">{r.name}</span>
                      )}
                      <Badge tone={r.listType === "want_to_try" ? "brand" : "green"}>
                        {r.listType === "want_to_try" ? "Want to try" : "Been"}
                      </Badge>
                      {r.priceTier && <span className="text-xs font-medium text-ink-500">{r.priceTier}</span>}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-ink-500">
                      {r.cuisine && <span>{r.cuisine}</span>}
                      {(r.neighborhood || r.city) && (
                        <span className="inline-flex items-center gap-0.5">
                          <MapPin className="size-3" /> {[r.neighborhood, r.city].filter(Boolean).join(", ")}
                        </span>
                      )}
                      {r.notes && <span className="truncate italic text-ink-400">&ldquo;{r.notes}&rdquo;</span>}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemove(r.id)}
                    className="rounded-full p-1.5 text-ink-400 opacity-100 hover:bg-red-50 hover:text-red-600 sm:opacity-0 sm:group-hover:opacity-100"
                    aria-label={`Remove ${r.name}`}
                  >
                    <Trash2 className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <BeliImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={(list) => {
          onImported(list);
          if (!expanded) onToggleExpand();
        }}
      />
    </Card>
  );
}

const MAPPING_FIELDS: { key: keyof RestaurantCsvMapping; label: string; required?: boolean }[] = [
  { key: "name", label: "Restaurant name", required: true },
  { key: "listType", label: "List (Been / Want to try)" },
  { key: "rating", label: "Beli score / Rating" },
  { key: "cuisine", label: "Cuisine" },
  { key: "neighborhood", label: "Neighborhood / Area" },
  { key: "city", label: "City" },
  { key: "priceTier", label: "Price ($–$$$$)" },
  { key: "notes", label: "Notes" },
  { key: "url", label: "Link / URL" },
];

function BeliImportModal({
  open,
  onClose,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  onImported: (list: UserRestaurantDTO[]) => void;
}) {
  const toast = useToast();
  const [csvText, setCsvText] = useState("");
  const [defaultListType, setDefaultListType] = useState<"been" | "want_to_try">("been");
  const [customMapping, setCustomMapping] = useState<RestaurantCsvMapping | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const inspection = useMemo(() => (csvText.trim() ? inspectRestaurantCsv(csvText) : null), [csvText]);
  const activeMapping = useMemo<RestaurantCsvMapping>(
    () => customMapping ?? inspection?.autoMapping ?? { name: 0 },
    [customMapping, inspection],
  );

  const preview = useMemo(() => {
    if (!csvText.trim() || !inspection?.headers.length) return [];
    return parseRestaurantCsv(csvText, { mapping: activeMapping, defaultListType });
  }, [csvText, inspection, activeMapping, defaultListType]);

  const setCsv = (text: string) => {
    setCsvText(text);
    setCustomMapping(null);
    setError(null);
  };

  const setFieldCol = (key: keyof RestaurantCsvMapping, colIdx: number) => {
    setCustomMapping({ ...activeMapping, [key]: colIdx });
  };

  const runImport = async () => {
    if (!preview.length) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ imported: number; updated: number; restaurants: UserRestaurantDTO[] }>(
        "POST",
        "/api/me/restaurants/import",
        {
          csv: csvText,
          defaultListType,
          mapping: activeMapping,
        },
      );
      onImported(res.restaurants);
      const parts = [
        res.imported ? `${res.imported} added` : null,
        res.updated ? `${res.updated} updated` : null,
      ].filter(Boolean);
      toast(`Restaurants imported (${parts.join(", ") || "up to date"}) 🍽️`);
      setCsvText("");
      setCustomMapping(null);
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Import restaurants from Beli CSV"
      footer={
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-ink-500">
            {preview.length > 0 ? `${preview.length} restaurant${preview.length === 1 ? "" : "s"} ready to import` : "Upload or paste a CSV"}
          </span>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={runImport} loading={busy} disabled={preview.length === 0}>
              Import {preview.length > 0 ? preview.length : ""}
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-ink-600">
          Upload a CSV exported from <b>Beli</b> (or any restaurant spreadsheet). Columns are auto-detected, and you can adjust the mapping below before importing.
        </p>

        <input
          ref={fileRef}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            setCsv(await file.text());
          }}
        />
        <Button type="button" variant="secondary" className="w-full" onClick={() => fileRef.current?.click()}>
          <Upload className="size-4" /> {csvText ? "CSV loaded ✓ (choose another file)" : "Choose Beli / restaurant CSV file"}
        </Button>

        <Field label="Or paste CSV text">
          <textarea
            value={csvText}
            onChange={(e) => setCsv(e.target.value)}
            rows={4}
            placeholder={"Name,List,Score,Cuisine,Neighborhood,Price,Notes\nNopa,Been,9.2,Californian,Alamo Square,$$$,Best pork chop\nSan Ho Won,Want to Try,,Korean,Mission,$$$,"}
            className="w-full rounded-xl bg-white p-3 font-mono text-xs text-ink-900 ring-1 ring-ink-200 placeholder:text-ink-400 focus:outline-none focus:ring-2 focus:ring-brand-400"
          />
        </Field>

        {inspection && inspection.headers.length > 0 && (
          <>
            <div className="rounded-xl bg-ink-50 p-3.5 ring-1 ring-ink-200/70">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-600">Column mapping</h3>
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-ink-500">Default list if blank:</span>
                  <select
                    value={defaultListType}
                    onChange={(e) => setDefaultListType(e.target.value as "been" | "want_to_try")}
                    className="rounded-lg bg-white px-2 py-1 text-xs font-medium text-ink-800 ring-1 ring-ink-200"
                  >
                    <option value="been">Been</option>
                    <option value="want_to_try">Want to try</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {MAPPING_FIELDS.map((f) => {
                  const val = activeMapping[f.key] ?? -1;
                  return (
                    <label key={f.key} className="block">
                      <span className="mb-0.5 block text-[11px] font-medium text-ink-600">
                        {f.label}
                        {f.required && <span className="text-brand-600"> *</span>}
                      </span>
                      <select
                        value={val}
                        onChange={(e) => setFieldCol(f.key, Number(e.target.value))}
                        className="h-8 w-full rounded-lg bg-white px-2 text-xs text-ink-800 ring-1 ring-ink-200"
                      >
                        {!f.required && <option value={-1}>— Not mapped —</option>}
                        {inspection.headers.map((h, i) => (
                          <option key={`${h}-${i}`} value={i}>
                            {h || `Column ${i + 1}`}
                          </option>
                        ))}
                      </select>
                    </label>
                  );
                })}
              </div>
            </div>

            {preview.length > 0 && (
              <div>
                <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-ink-500">
                  Preview (showing {Math.min(5, preview.length)} of {preview.length})
                </h3>
                <div className="overflow-x-auto rounded-xl ring-1 ring-ink-200/70">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-ink-50 text-ink-500">
                      <tr>
                        <th className="px-2.5 py-1.5 font-medium">Name</th>
                        <th className="px-2.5 py-1.5 font-medium">List</th>
                        <th className="px-2.5 py-1.5 font-medium">Score</th>
                        <th className="px-2.5 py-1.5 font-medium">Cuisine</th>
                        <th className="px-2.5 py-1.5 font-medium">Area</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-ink-100 bg-white">
                      {preview.slice(0, 5).map((r, i) => (
                        <tr key={`${r.name}-${i}`}>
                          <td className="px-2.5 py-1.5 font-medium text-ink-900">{r.name}</td>
                          <td className="px-2.5 py-1.5">
                            <span className={r.listType === "want_to_try" ? "text-brand-600" : "text-emerald-700"}>
                              {r.listType === "want_to_try" ? "Want to try" : "Been"}
                            </span>
                          </td>
                          <td className="px-2.5 py-1.5 text-ink-700">
                            {r.rating != null ? (
                              <span className="inline-flex items-center gap-0.5">
                                <Star className="size-3 fill-amber-400 text-amber-400" /> {r.rating}
                              </span>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td className="px-2.5 py-1.5 text-ink-600">{r.cuisine ?? "—"}</td>
                          <td className="px-2.5 py-1.5 text-ink-600">
                            {[r.neighborhood, r.city].filter(Boolean).join(", ") || "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}

        {error && <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{error}</p>}
      </div>
    </Modal>
  );
}
