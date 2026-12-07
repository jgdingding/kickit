"use client";

import clsx from "clsx";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Clock, ExternalLink, MapPin, Plus, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { EventImage } from "@/components/event-card";
import { Badge } from "@/components/ui";
import { categoryEmoji } from "@/lib/categories";
import { formatDate, formatTime } from "@/lib/time";
import { formatPrice, SOURCE_LABELS, type EventDTO } from "@/lib/types";

const SF_CENTER: [number, number] = [37.7749, -122.4194];

export type EventMapProps = {
  events: EventDTO[];
  onAdd?: (e: EventDTO) => void;
  onRemove?: (e: EventDTO) => void;
  addedIds?: Set<string>;
  removableIds?: Set<string>;
  className?: string;
};

function markerIcon(emoji: string, approx: boolean, active: boolean) {
  const cls = [
    "kk-pin",
    approx ? "kk-pin-approx" : "kk-pin-exact",
    active ? "kk-pin-active" : "",
  ]
    .filter(Boolean)
    .join(" ");
  return L.divIcon({
    className: "",
    html: `<div class="${cls}"><span>${emoji}</span></div>`,
    iconSize: active ? [36, 36] : [30, 30],
    iconAnchor: active ? [18, 18] : [15, 15],
  });
}

export default function EventMapInner({ events, onAdd, onRemove, addedIds, removableIds, className }: EventMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const markersRef = useRef(new Map<string, L.Marker>());
  const prevIdsRef = useRef("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const mappable = useMemo(
    () =>
      events.filter(
        (e): e is EventDTO & { lat: number; lng: number } =>
          e.lat != null && e.lng != null && e.lat >= 36.8 && e.lat <= 38.9 && e.lng >= -123.5 && e.lng <= -121.0,
      ),
    [events],
  );
  const unmappedCount = events.length - mappable.length;
  const selected = useMemo(() => mappable.find((e) => e.id === selectedId) ?? null, [mappable, selectedId]);

  // Initialize Leaflet map once.
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: SF_CENTER,
      zoom: 12,
      zoomControl: true,
      scrollWheelZoom: true,
    });
    // Minimalist light-gray canvas + subtle city/neighborhood labels (no street-name clutter or API key).
    L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}", {
      attribution: "Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ",
      maxZoom: 16,
    }).addTo(map);
    L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}", {
      maxZoom: 16,
      zIndex: 2,
    }).addTo(map);
    const layer = L.layerGroup().addTo(map);
    map.on("click", () => setSelectedId(null));
    mapRef.current = map;
    layerRef.current = layer;

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  // Re-plot markers when the filtered events list changes.
  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    markersRef.current.clear();

    const coords: [number, number][] = [];
    for (const e of mappable) {
      const emoji = categoryEmoji(e.category);
      const marker = L.marker([e.lat, e.lng], {
        icon: markerIcon(emoji, e.coordsApproximate, e.id === selectedId),
        zIndexOffset: e.id === selectedId ? 500 : e.coordsApproximate ? 0 : 100,
      });
      marker.bindTooltip(e.title, { direction: "top", offset: [0, -14], opacity: 0.95 });
      marker.on("click", (ev) => {
        L.DomEvent.stopPropagation(ev);
        setSelectedId(e.id);
      });
      marker.addTo(layer);
      markersRef.current.set(e.id, marker);
      coords.push([e.lat, e.lng]);
    }

    const sig = mappable.map((e) => e.id).join(",");
    if (sig !== prevIdsRef.current) {
      prevIdsRef.current = sig;
      if (coords.length > 0) {
        const bounds = L.latLngBounds(coords);
        map.fitBounds(bounds, { padding: [44, 44], maxZoom: 14 });
      } else {
        map.setView(SF_CENTER, 12);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mappable]);

  // Update active pin highlight without redrawing all markers.
  useEffect(() => {
    for (const e of mappable) {
      const m = markersRef.current.get(e.id);
      if (!m) continue;
      const active = e.id === selectedId;
      m.setIcon(markerIcon(categoryEmoji(e.category), e.coordsApproximate, active));
      m.setZIndexOffset(active ? 500 : e.coordsApproximate ? 0 : 100);
    }
    if (selected && mapRef.current) {
      mapRef.current.panTo([selected.lat, selected.lng], { animate: true, duration: 0.3 });
    }
  }, [selectedId, selected, mappable]);

  const price = selected ? formatPrice(selected) : null;
  const added = selected ? addedIds?.has(selected.id) : false;
  const canRemove = Boolean(selected && onRemove && (!removableIds || removableIds.has(selected.id)));

  return (
    <div className={clsx("relative isolate overflow-hidden rounded-2xl bg-ink-100 ring-1 ring-ink-200/80", className ?? "h-[66vh] min-h-[440px]")}>
      <div ref={containerRef} className="size-full" />

      {/* Count & legend pill */}
      <div className="pointer-events-none absolute right-3 top-3 z-[400] flex flex-wrap items-center justify-end gap-1.5">
        <span className="rounded-full bg-white/95 px-3 py-1 text-xs font-medium text-ink-800 shadow-sm ring-1 ring-ink-200/80 backdrop-blur">
          {mappable.length} on map
          {unmappedCount > 0 ? <span className="text-ink-400"> · {unmappedCount} no location</span> : null}
        </span>
      </div>

      {/* Selected event floating preview card */}
      {selected && (
        <div className="absolute inset-x-3 bottom-3 z-[400] mx-auto max-w-md animate-slide-up">
          <div className="relative flex overflow-hidden rounded-2xl bg-white shadow-pop ring-1 ring-ink-200">
            <EventImage src={selected.imageUrl} emoji={categoryEmoji(selected.category)} className="w-24 shrink-0 sm:w-28" />
            <div className="flex min-w-0 flex-1 flex-col gap-1 p-3 pr-8">
              <div className="flex flex-wrap items-center gap-1">
                {price && <Badge tone={price === "Free" ? "green" : "neutral"}>{price}</Badge>}
                {selected.neighborhood && <Badge tone="blue">{selected.neighborhood}</Badge>}
                {selected.coordsApproximate && <Badge tone="amber">approx. area</Badge>}
              </div>
              <a
                href={selected.url}
                target="_blank"
                rel="noreferrer"
                className="line-clamp-2 text-sm font-semibold leading-snug text-ink-900 hover:underline"
              >
                {selected.title}
              </a>
              <div className="flex flex-col gap-0.5 text-xs text-ink-500">
                <span className="flex items-center gap-1">
                  <Clock className="size-3 shrink-0" />
                  {formatDate(selected.date)}
                  {selected.startTime && ` · ${formatTime(selected.startTime)}`}
                  {selected.endTime && `–${formatTime(selected.endTime)}`}
                </span>
                {(selected.venue || selected.address) && (
                  <span className="flex items-center gap-1 truncate">
                    <MapPin className="size-3 shrink-0" />
                    <span className="truncate">{selected.venue ?? selected.address}</span>
                  </span>
                )}
              </div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <a
                  href={selected.url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1 text-xs text-ink-400 hover:text-ink-700"
                >
                  {SOURCE_LABELS[selected.source] ?? selected.source}
                  <ExternalLink className="size-3" />
                </a>
                {onAdd && (
                  <button
                    type="button"
                    onClick={() => (added ? (canRemove && onRemove?.(selected)) : onAdd(selected))}
                    disabled={added && !canRemove}
                    className={clsx(
                      "group/btn flex h-7 items-center gap-1 rounded-full px-3 text-xs font-semibold transition active:scale-95",
                      added
                        ? canRemove
                          ? "bg-emerald-100 text-emerald-800 hover:bg-red-100 hover:text-red-700"
                          : "bg-emerald-100 text-emerald-800"
                        : "bg-ink-900 text-white hover:bg-ink-700",
                    )}
                  >
                    {added ? (
                      canRemove ? (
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
            <button
              type="button"
              onClick={() => setSelectedId(null)}
              aria-label="Close preview"
              className="absolute right-2 top-2 rounded-full p-1 text-ink-400 hover:bg-ink-100 hover:text-ink-700"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
