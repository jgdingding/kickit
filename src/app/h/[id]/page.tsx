import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { APP_NAME } from "@/lib/brand";
import { getHangoutPreview } from "@/lib/hangouts";
import { formatDate, formatDateRange, formatMinRange } from "@/lib/time";
import { HangoutClient } from "./hangout-client";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await connection();
  const { id } = await params;
  const h = await getHangoutPreview(id);
  if (!h) {
    return {
      title: "Let's Hangout",
      openGraph: {
        title: `Let's Hangout · ${APP_NAME}`,
        description: "Mark when you're free and vote on what to do.",
        siteName: APP_NAME,
      },
    };
  }

  const shareTitle = `Let's Hangout: ${h.title}`;
  const description =
    h.status === "locked" && h.lockedDate && h.lockedStartMin != null && h.lockedEndMin != null
      ? `It's a plan! ${formatDate(h.lockedDate, { long: true })} · ${formatMinRange(h.lockedStartMin, h.lockedEndMin)}. Tap to see details & add to your calendar.`
      : `${h.hostName ? `${h.hostName} invited you · ` : ""}${formatDateRange(h.startDate, h.endDate)}. Mark when you're free and vote on what to do!${h.description ? ` — ${h.description.slice(0, 120)}` : ""}`;

  return {
    title: shareTitle,
    description,
    openGraph: {
      title: shareTitle,
      description,
      siteName: APP_NAME,
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: shareTitle,
      description,
    },
  };
}

async function DynamicMarker() {
  await connection();
  return null;
}

export default function HangoutPage() {
  return (
    <>
      <Suspense fallback={<PageSkeleton />}>
        <HangoutClient />
      </Suspense>
      <Suspense fallback={null}>
        <DynamicMarker />
      </Suspense>
    </>
  );
}
