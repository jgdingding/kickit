import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { DiscoverClient } from "./discover-client";

export const metadata: Metadata = { title: "Discover" };

export default function DiscoverPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <DiscoverClient />
    </Suspense>
  );
}
