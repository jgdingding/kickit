import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { MeClient } from "./me-client";

export const metadata: Metadata = { title: "My stuff" };

export default function MePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <MeClient />
    </Suspense>
  );
}
