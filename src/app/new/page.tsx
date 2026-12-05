import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { NewHangoutClient } from "./new-client";

export const metadata: Metadata = { title: "New hangout" };

export default function NewHangoutPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NewHangoutClient />
    </Suspense>
  );
}
