"use client";

import clsx from "clsx";
import { Check, ExternalLink, Flame, MapPin, Plus, Search, Star, Utensils } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Badge, Button, Chip, Field, Input, Modal, Select, Textarea, useToast } from "@/components/ui";
import { api, useMe } from "@/lib/client";
import {
  CUISINE_CHIPS,
  DINING_LOCATIONS,
  type PlaceSearchResult,
} from "@/lib/restaurants-shared";
import type { HangoutDTO, OptionDTO, UserRestaurantDTO } from "@/lib/types";
import type { OptionActions } from "./what-tab";

type PlacesSearchRes = {
  configured: boolean;
  cached: boolean;
  quotaExceeded: boolean;
  usage?: { used: number; limit: number };
  results: PlaceSearchResult[];
};

type PooledRestaurant = {
  key: string;
  name: string;
  cuisine: string | null;
  neighborhood: string | null;
  city: string | null;
  address: string | null;
  priceTier: string | null;
  url: string | null;
  placeId: string | null;
  lat: number | null;
  lng: number | null;
  wantBy: string[];
  beenBy: { name: string; rating: number | null }[];
  notes: string | null;
  topRating: number | null;
};

export function AddDiningModal({
  open,
  onClose,
  data,
  actions,
  initialTab = "beli",
  nearSpot,
}: {
  open: boolean;
  onClose: () => void;
  data: HangoutDTO;
  actions: OptionActions;
  initialTab?: "beli" | "search" | "manual";
  /** Optional anchor (e.g., top-voted theater/activity) for proximity search in combined hangouts. */
  nearSpot?: { label: string; lat: number; lng: number } | null;
}) {
  const toast = useToast();
  const { restaurants: myRestaurants, mutate: mutateMe } = useMe();
  const [tab, setTab] = useState<"beli" | "search" | "manual">(initialTab);

  // Beli / Group saved filter state
  const [beliFilter, setBeliFilter] = useState<"all" | "overlap" | "want_to_try" | "been">("all");
  const [beliQuery, setBeliQuery] = useState("");

  // Google Places search state
  const [q, setQ] = useState("");
  const [cuisine, setCuisine] = useState("");
  const [location, setLocation] = useState<string>(nearSpot ? "__near__" : "San Francisco");
  const [minRating, setMinRating] = useState<string>("4.0");
  const [priceTiers, setPriceTiers] = useState<string[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchRes, setSearchRes] = useState<PlacesSearchRes | null>(null);
  const [searchErr, setSearchErr] = useState<string | null>(null);

  // Manual add state
  const [mName, setMName] = useState("");
  const [mCuisine, setMCuisine] = useState("");
  const [mNeighborhood, setMNeighborhood] = useState("");
  const [mPrice, setMPrice] = useState<"" | "$" | "$$" | "$$$" | "$$$$">("$$");
  const [mRating, setMRating] = useState("");
  const [mUrl, setMUrl] = useState("");
  const [mNotes, setMNotes] = useState("");
  const [mSaveToProfile, setMSaveToProfile] = useState(true);

  const meId = data.me!.id;
  const isHost = data.me!.isHost;
  const canRemove = (o: OptionDTO) => o.addedBy === meId || isHost;

  const existingByName = useMemo(() => {
    const map = new Map<string, OptionDTO>();
    for (const o of data.options) {
      if (o.module === "dining" || o.type === "restaurant") {
        map.set(o.title.toLowerCase(), o);
      }
    }
    return map;
  }, [data.options]);

  // Pool all participants' Beli / saved restaurants and detect overlaps.
  const pooled = useMemo<PooledRestaurant[]>(() => {
    const byKey = new Map<string, PooledRestaurant>();
    const sources: { userId: string; name: string; restaurants: UserRestaurantDTO[] }[] = [
      ...data.groupRestaurants.filter((g) => g.userId !== meId),
      ...(myRestaurants.length ? [{ userId: meId, name: data.me!.name, restaurants: myRestaurants }] : []),
    ];

    for (const src of sources) {
      for (const r of src.restaurants) {
        const key = r.name.trim().toLowerCase();
        let entry = byKey.get(key);
        if (!entry) {
          entry = {
            key,
            name: r.name,
            cuisine: r.cuisine,
            neighborhood: r.neighborhood,
            city: r.city,
            address: r.address,
            priceTier: r.priceTier,
            url: r.url,
            placeId: r.placeId,
            lat: r.lat,
            lng: r.lng,
            wantBy: [],
            beenBy: [],
            notes: r.notes,
            topRating: r.rating,
          };
          byKey.set(key, entry);
        } else {
          entry.cuisine ??= r.cuisine;
          entry.neighborhood ??= r.neighborhood;
          entry.city ??= r.city;
          entry.address ??= r.address;
          entry.priceTier ??= r.priceTier;
          entry.url ??= r.url;
          entry.placeId ??= r.placeId;
          entry.notes ??= r.notes;
          if (r.rating != null && (entry.topRating == null || r.rating > entry.topRating)) {
            entry.topRating = r.rating;
          }
        }
        if (r.listType === "want_to_try") {
          if (!entry.wantBy.includes(src.name)) entry.wantBy.push(src.name);
        } else if (!entry.beenBy.some((b) => b.name === src.name)) {
          entry.beenBy.push({ name: src.name, rating: r.rating });
        }
      }
    }

    return [...byKey.values()].sort((a, b) => {
      const aOverlap = a.wantBy.length + a.beenBy.length;
      const bOverlap = b.wantBy.length + b.beenBy.length;
      if (bOverlap !== aOverlap) return bOverlap - aOverlap;
      if (b.wantBy.length !== a.wantBy.length) return b.wantBy.length - a.wantBy.length;
      return (b.topRating ?? -1) - (a.topRating ?? -1) || a.name.localeCompare(b.name);
    });
  }, [data.groupRestaurants, data.me, meId, myRestaurants]);

  const overlapCount = pooled.filter((p) => p.wantBy.length + p.beenBy.length >= 2).length;

  const filteredPooled = useMemo(() => {
    const term = beliQuery.trim().toLowerCase();
    return pooled.filter((p) => {
      if (beliFilter === "overlap" && p.wantBy.length + p.beenBy.length < 2) return false;
      if (beliFilter === "want_to_try" && p.wantBy.length === 0) return false;
      if (beliFilter === "been" && p.beenBy.length === 0) return false;
      if (!term) return true;
      return [p.name, p.cuisine, p.neighborhood, p.city].some((s) => s?.toLowerCase().includes(term));
    });
  }, [pooled, beliFilter, beliQuery]);

  const togglePooled = (p: PooledRestaurant) => {
    const existing = existingByName.get(p.name.toLowerCase());
    if (existing) {
      if (canRemove(existing)) {
        actions.removeOption(existing);
        toast(`Removed ${p.name}`);
      }
      return;
    }
    const loc = [p.neighborhood, p.city].filter(Boolean).join(", ") || p.address || null;
    const descBits = [
      p.cuisine,
      p.wantBy.length ? `Want to try: ${p.wantBy.join(", ")}` : null,
      p.beenBy.length
        ? `Ranked by ${p.beenBy.map((b) => (b.rating != null ? `${b.name} (${b.rating})` : b.name)).join(", ")}`
        : null,
      p.notes,
    ].filter(Boolean);

    actions.addOption({
      type: "restaurant",
      module: "dining",
      title: p.name,
      emoji: "🍽️",
      description: descBits.join(" · ") || null,
      location: loc,
      priceText: p.priceTier,
      url: p.url,
      metadata: {
        placeId: p.placeId,
        cuisine: p.cuisine,
        priceLevel: p.priceTier,
        neighborhood: p.neighborhood,
        address: p.address,
        lat: p.lat,
        lng: p.lng,
        beliScore: p.topRating,
        beliList: p.wantBy.length ? "want_to_try" : "been",
      },
    });
    toast(`Added ${p.name} 🍽️`);
  };

  const togglePrice = (p: string) =>
    setPriceTiers((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]));

  const runSearch = async (overrides?: { cuisine?: string; location?: string }) => {
    setSearching(true);
    setSearchErr(null);
    const activeCuisine = overrides?.cuisine !== undefined ? overrides.cuisine : cuisine;
    const activeLoc = overrides?.location !== undefined ? overrides.location : location;
    try {
      const qs = new URLSearchParams();
      if (q.trim()) qs.set("q", q.trim());
      if (activeCuisine) qs.set("cuisine", activeCuisine);
      if (activeLoc === "__near__" && nearSpot) {
        qs.set("nearLat", String(nearSpot.lat));
        qs.set("nearLng", String(nearSpot.lng));
      } else if (activeLoc) {
        qs.set("location", activeLoc);
      }
      if (minRating && minRating !== "0") qs.set("minRating", minRating);
      if (priceTiers.length) qs.set("price", priceTiers.join(","));

      const res = await api<PlacesSearchRes>("GET", `/api/restaurants/search?${qs}`);
      setSearchRes(res);
    } catch (err) {
      setSearchErr((err as Error).message);
    } finally {
      setSearching(false);
    }
  };

  const togglePlace = (p: PlaceSearchResult) => {
    const existing = existingByName.get(p.name.toLowerCase());
    if (existing) {
      if (canRemove(existing)) {
        actions.removeOption(existing);
        toast(`Removed ${p.name}`);
      }
      return;
    }
    const descBits = [
      p.cuisine,
      p.rating != null ? `★ ${p.rating}${p.reviewCount ? ` (${p.reviewCount.toLocaleString()})` : ""}` : null,
      p.summary,
    ].filter(Boolean);

    actions.addOption({
      type: "restaurant",
      module: "dining",
      title: p.name,
      emoji: "🍽️",
      description: descBits.join(" · ") || null,
      location: p.address || p.neighborhood || null,
      priceText: p.priceTier,
      url: p.url,
      metadata: {
        placeId: p.placeId,
        cuisine: p.cuisine,
        rating: p.rating,
        reviewCount: p.reviewCount,
        priceLevel: p.priceTier,
        neighborhood: p.neighborhood,
        address: p.address,
        lat: p.lat,
        lng: p.lng,
      },
    });
    toast(`Added ${p.name} 🍽️`);
  };

  const addManual = (e: React.FormEvent) => {
    e.preventDefault();
    if (!mName.trim()) return;
    const score = mRating.trim() ? Number.parseFloat(mRating.trim()) : null;
    const validScore = score != null && Number.isFinite(score) && score >= 0 && score <= 10 ? Math.round(score * 10) / 10 : null;

    if (mSaveToProfile) {
      void api<{ restaurant: UserRestaurantDTO }>("POST", "/api/me/restaurants", {
        name: mName.trim(),
        cuisine: mCuisine.trim() || null,
        neighborhood: mNeighborhood.trim() || null,
        priceTier: mPrice || null,
        rating: validScore,
        listType: "want_to_try",
        notes: mNotes.trim() || null,
        url: mUrl.trim() || null,
        source: "manual",
      })
        .then(({ restaurant }) => {
          mutateMe((cur) => (cur ? { ...cur, restaurants: [restaurant, ...cur.restaurants] } : cur), { revalidate: false });
        })
        .catch(() => {});
    }

    const descBits = [mCuisine.trim(), validScore != null ? `Beli ${validScore}` : null, mNotes.trim()].filter(Boolean);
    actions.addOption({
      type: "restaurant",
      module: "dining",
      title: mName.trim(),
      emoji: "🍽️",
      description: descBits.join(" · ") || null,
      location: mNeighborhood.trim() || null,
      priceText: mPrice || null,
      url: mUrl.trim() || null,
      metadata: {
        cuisine: mCuisine.trim() || null,
        neighborhood: mNeighborhood.trim() || null,
        priceLevel: mPrice || null,
        beliScore: validScore,
      },
    });
    toast(`Added ${mName.trim()} 🍽️`);
    setMName("");
    setMNotes("");
    setMUrl("");
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="Add restaurants">
      <div className="space-y-4">
        {/* Sub-tabs */}
        <div className="flex rounded-full bg-ink-100 p-1">
          {(
            [
              ["beli", `Group's Beli (${pooled.length})`],
              ["search", "Search"],
              ["manual", "Add manually"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={clsx(
                "h-9 flex-1 rounded-full text-xs font-medium transition sm:text-sm",
                tab === k ? "bg-white text-ink-900 shadow-sm" : "text-ink-500 hover:text-ink-800",
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Tab 1: Group's Beli & Saved Restaurants */}
        {tab === "beli" && (
          <div className="space-y-3">
            {pooled.length === 0 ? (
              <div className="rounded-xl bg-ink-50 p-5 text-center text-sm text-ink-600">
                <p className="font-medium text-ink-800">Nobody in this hangout has imported a Beli list yet.</p>
                <p className="mt-1 text-xs text-ink-500">
                  Import your Beli CSV on{" "}
                  <Link href="/me" className="font-semibold text-brand-600 hover:underline">
                    Your stuff
                  </Link>{" "}
                  to automatically see overlaps with friends, or search restaurants right now.
                </p>
                <div className="mt-3 flex justify-center gap-2">
                  <Button size="sm" onClick={() => setTab("search")}>
                    <Search className="size-3.5" /> Search restaurants
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setTab("manual")}>
                    <Plus className="size-3.5" /> Add manually
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Chip active={beliFilter === "all"} onClick={() => setBeliFilter("all")} className="h-8 text-xs">
                    All ({pooled.length})
                  </Chip>
                  {overlapCount > 0 && (
                    <Chip active={beliFilter === "overlap"} onClick={() => setBeliFilter("overlap")} className="h-8 text-xs">
                      🔥 Overlaps ({overlapCount})
                    </Chip>
                  )}
                  <Chip active={beliFilter === "want_to_try"} onClick={() => setBeliFilter("want_to_try")} className="h-8 text-xs">
                    🔖 Want to try
                  </Chip>
                  <Chip active={beliFilter === "been"} onClick={() => setBeliFilter("been")} className="h-8 text-xs">
                    ✓ Been &amp; ranked
                  </Chip>
                </div>

                {pooled.length > 5 && (
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-400" />
                    <Input
                      value={beliQuery}
                      onChange={(e) => setBeliQuery(e.target.value)}
                      placeholder="Filter by name, cuisine, or neighborhood…"
                      className="h-9 pl-9 text-sm"
                    />
                  </div>
                )}

                <div className="max-h-96 space-y-2 overflow-y-auto pr-0.5">
                  {filteredPooled.map((p) => {
                    const existing = existingByName.get(p.name.toLowerCase());
                    const removable = Boolean(existing && canRemove(existing));
                    const isOverlap = p.wantBy.length + p.beenBy.length >= 2;
                    return (
                      <button
                        key={p.key}
                        type="button"
                        disabled={Boolean(existing) && !removable}
                        onClick={() => togglePooled(p)}
                        className={clsx(
                          "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left ring-1 transition active:scale-[0.99]",
                          existing
                            ? "bg-brand-50/70 ring-brand-300"
                            : "bg-white ring-ink-200 hover:bg-ink-50 hover:ring-ink-300",
                        )}
                      >
                        <span
                          className={clsx(
                            "flex size-9 shrink-0 items-center justify-center rounded-lg text-xs font-semibold",
                            p.topRating != null ? "bg-brand-100 text-brand-700" : "bg-ink-100 text-base",
                          )}
                        >
                          {p.topRating != null ? p.topRating.toFixed(1) : "🍽️"}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-sm font-semibold text-ink-900">{p.name}</span>
                            {isOverlap && (
                              <Badge tone="brand" className="gap-0.5">
                                <Flame className="size-3" /> {p.wantBy.length + p.beenBy.length} in group
                              </Badge>
                            )}
                            {p.priceTier && <span className="text-xs text-ink-500">{p.priceTier}</span>}
                          </div>
                          <div className="mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5 text-xs text-ink-500">
                            {p.cuisine && <span>{p.cuisine}</span>}
                            {(p.neighborhood || p.city) && (
                              <span className="inline-flex items-center gap-0.5">
                                <MapPin className="size-3" /> {[p.neighborhood, p.city].filter(Boolean).join(", ")}
                              </span>
                            )}
                            {p.wantBy.length > 0 && (
                              <span className="text-brand-700">Want: {p.wantBy.join(", ")}</span>
                            )}
                            {p.beenBy.length > 0 && (
                              <span>
                                Been:{" "}
                                {p.beenBy
                                  .map((b) => (b.rating != null ? `${b.name} (${b.rating})` : b.name))
                                  .join(", ")}
                              </span>
                            )}
                          </div>
                        </div>
                        <span
                          className={clsx(
                            "shrink-0 rounded-full px-2.5 py-1 text-xs font-medium",
                            existing ? "bg-brand-500 text-white" : "bg-ink-100 text-ink-700",
                          )}
                        >
                          {existing ? (removable ? "Added ✓" : "Added") : "+ Add"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}

        {/* Tab 2: Live Google Places Restaurant Search */}
        {tab === "search" && (
          <div className="space-y-3">
            {!data.features.googlePlacesEnabled && (
              <div className="rounded-xl bg-amber-50 p-3.5 text-xs text-amber-900">
                <b>Google Places search isn&apos;t configured yet.</b> Enable <b>Places API (New)</b> in your Google Cloud project
                and set <code className="rounded bg-amber-100 px-1">GOOGLE_PLACES_API_KEY</code> in{" "}
                <code className="rounded bg-amber-100 px-1">.env.local</code> (cached + capped to stay inside the free monthly tier).
                Until then, use <b>Group&apos;s Beli</b> or{" "}
                <button type="button" onClick={() => setTab("manual")} className="font-semibold underline">
                  Add manually
                </button>
                .
              </div>
            )}

            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void runSearch();
              }}
            >
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-400" />
                <Input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Craving, dish, or spot (e.g. ramen, burrata, Nopa)…"
                  className="pl-9"
                />
              </div>
              <Button type="submit" loading={searching} disabled={!data.features.googlePlacesEnabled}>
                Search
              </Button>
            </form>

            {/* Cuisine chips */}
            <div className="flex flex-wrap gap-1.5">
              {CUISINE_CHIPS.map((c) => {
                const on = cuisine === c;
                return (
                  <Chip
                    key={c}
                    active={on}
                    onClick={() => {
                      const next = on ? "" : c;
                      setCuisine(next);
                      if (data.features.googlePlacesEnabled) void runSearch({ cuisine: next });
                    }}
                    className="h-7 px-2.5 text-xs"
                  >
                    {c}
                  </Chip>
                );
              })}
            </div>

            {/* Location, Rating, Price */}
            <div className="grid gap-2 sm:grid-cols-3">
              <Field label="Area">
                <Select
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="h-9 text-xs"
                >
                  {nearSpot && <option value="__near__">📍 Near {nearSpot.label}</option>}
                  {DINING_LOCATIONS.map((l) => (
                    <option key={l.label} value={l.label}>
                      {l.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Min rating">
                <Select value={minRating} onChange={(e) => setMinRating(e.target.value)} className="h-9 text-xs">
                  <option value="0">Any rating</option>
                  <option value="4.0">★ 4.0+</option>
                  <option value="4.3">★ 4.3+</option>
                  <option value="4.5">★ 4.5+</option>
                </Select>
              </Field>
              <Field label="Price">
                <div className="flex h-9 items-center gap-1">
                  {["$", "$$", "$$$", "$$$$"].map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => togglePrice(p)}
                      className={clsx(
                        "h-9 flex-1 rounded-lg text-xs font-medium ring-1 transition",
                        priceTiers.includes(p)
                          ? "bg-ink-900 text-white ring-ink-900"
                          : "bg-white text-ink-600 ring-ink-200 hover:ring-ink-300",
                      )}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </Field>
            </div>

            {searchErr && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{searchErr}</p>}

            {searchRes?.quotaExceeded && (
              <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
                Monthly Google Places cap reached ({searchRes.usage?.used}/{searchRes.usage?.limit}). Use Group&apos;s Beli or Manual add.
              </p>
            )}

            {searchRes && searchRes.configured && !searchRes.quotaExceeded && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-ink-400">
                  <span>{searchRes.results.length} restaurants</span>
                  {searchRes.usage && (
                    <span>
                      {searchRes.cached ? "Cached ✓ · " : ""}
                      {searchRes.usage.used}/{searchRes.usage.limit} monthly searches
                    </span>
                  )}
                </div>
                {searchRes.results.length === 0 ? (
                  <p className="rounded-xl bg-ink-50 p-4 text-center text-sm text-ink-500">
                    No restaurants matched those filters. Try widening the rating or price filter.
                  </p>
                ) : (
                  <div className="max-h-80 space-y-2 overflow-y-auto pr-0.5">
                    {searchRes.results.map((p) => {
                      const existing = existingByName.get(p.name.toLowerCase());
                      const removable = Boolean(existing && canRemove(existing));
                      return (
                        <div
                          key={p.placeId}
                          className="flex items-start gap-3 rounded-xl bg-white p-3 ring-1 ring-ink-200/70"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {p.url ? (
                                <a href={p.url} target="_blank" rel="noreferrer" className="font-semibold text-ink-900 hover:underline">
                                  {p.name}
                                  <ExternalLink className="ml-1 inline size-3 text-ink-400" />
                                </a>
                              ) : (
                                <span className="font-semibold text-ink-900">{p.name}</span>
                              )}
                              {p.rating != null && (
                                <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-amber-700">
                                  <Star className="size-3 fill-amber-400 text-amber-400" /> {p.rating}
                                  {p.reviewCount != null && (
                                    <span className="font-normal text-ink-400">({p.reviewCount.toLocaleString()})</span>
                                  )}
                                </span>
                              )}
                              {p.priceTier && <span className="text-xs font-medium text-ink-500">{p.priceTier}</span>}
                            </div>
                            <div className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-ink-500">
                              {p.cuisine && <span>{p.cuisine}</span>}
                              {p.address && (
                                <span className="inline-flex items-center gap-0.5 truncate">
                                  <MapPin className="size-3 shrink-0" /> {p.address}
                                </span>
                              )}
                            </div>
                            {p.summary && <p className="mt-1 line-clamp-2 text-xs text-ink-600">{p.summary}</p>}
                          </div>
                          <Button
                            size="sm"
                            variant={existing ? "secondary" : "primary"}
                            disabled={Boolean(existing) && !removable}
                            onClick={() => togglePlace(p)}
                            className="shrink-0"
                          >
                            {existing ? (
                              <>
                                <Check className="size-3.5" /> {removable ? "Added" : "Added"}
                              </>
                            ) : (
                              <>
                                <Plus className="size-3.5" /> Add
                              </>
                            )}
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Manual restaurant entry */}
        {tab === "manual" && (
          <form onSubmit={addManual} className="space-y-3">
            <Field label="Restaurant name">
              <Input
                value={mName}
                onChange={(e) => setMName(e.target.value)}
                placeholder="e.g. Nopa, Burma Superstar, Tartine Manufactory"
                maxLength={140}
                autoFocus
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Cuisine">
                <Input value={mCuisine} onChange={(e) => setMCuisine(e.target.value)} placeholder="e.g. Californian, Ramen" />
              </Field>
              <Field label="Neighborhood / location">
                <Input value={mNeighborhood} onChange={(e) => setMNeighborhood(e.target.value)} placeholder="e.g. Mission, Hayes Valley" />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Price">
                <Select value={mPrice} onChange={(e) => setMPrice(e.target.value as "" | "$" | "$$" | "$$$" | "$$$$")}>
                  <option value="">Not specified</option>
                  <option value="$">$ (Budget)</option>
                  <option value="$$">$$ (Moderate)</option>
                  <option value="$$$">$$$ (Upscale)</option>
                  <option value="$$$$">$$$$ (Splurge)</option>
                </Select>
              </Field>
              <Field label="Beli score / rating (optional)">
                <Input
                  type="number"
                  step="0.1"
                  min={0}
                  max={10}
                  value={mRating}
                  onChange={(e) => setMRating(e.target.value)}
                  placeholder="e.g. 9.1"
                />
              </Field>
            </div>
            <Field label="Google Maps / Yelp / Beli link (optional)">
              <Input value={mUrl} onChange={(e) => setMUrl(e.target.value)} placeholder="https://…" inputMode="url" />
            </Field>
            <Field label="Note (optional)">
              <Textarea value={mNotes} onChange={(e) => setMNotes(e.target.value)} placeholder="Get the garlic noodles!" rows={2} />
            </Field>
            <label className="flex items-center gap-2 text-xs text-ink-600">
              <input
                type="checkbox"
                checked={mSaveToProfile}
                onChange={(e) => setMSaveToProfile(e.target.checked)}
                className="size-4 accent-brand-500"
              />
              Also save to my Dining &amp; Beli &ldquo;Want to try&rdquo; list
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="ghost" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={!mName.trim()}>
                <Utensils className="size-4" /> Add restaurant
              </Button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}
