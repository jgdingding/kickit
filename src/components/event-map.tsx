"use client";

import dynamic from "next/dynamic";
import type { EventMapProps } from "./event-map-inner";

const EventMapInner = dynamic(() => import("./event-map-inner"), {
  ssr: false,
  loading: () => <div className="h-[66vh] min-h-[440px] animate-pulse rounded-2xl bg-ink-100 ring-1 ring-ink-200/80" />,
});

export function EventMap(props: EventMapProps) {
  return <EventMapInner {...props} />;
}
