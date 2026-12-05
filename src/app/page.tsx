import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { HomeClient } from "./home-client";

export default function HomePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <HomeClient />
    </Suspense>
  );
}
