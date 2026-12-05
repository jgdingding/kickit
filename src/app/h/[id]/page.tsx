import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { HangoutClient } from "./hangout-client";

export const metadata: Metadata = { title: "Hangout" };

export default function HangoutPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <HangoutClient />
    </Suspense>
  );
}
