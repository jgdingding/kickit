import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { Header, HeaderFallback } from "@/components/header";
import { ToastProvider } from "@/components/ui";
import { APP_NAME, APP_TAGLINE } from "@/lib/brand";
import "./globals.css";

const baseUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL
  ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
  : process.env.VERCEL_URL
    ? `https://${process.env.VERCEL_URL}`
    : process.env.APP_URL || "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(baseUrl),
  title: { default: `${APP_NAME}: ${APP_TAGLINE}`, template: `%s · ${APP_NAME}` },
  description:
    "Find things to do around the Bay, pool your friends' favorite activities, and find a time that works for everyone.",
  openGraph: {
    siteName: APP_NAME,
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#f45a38",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <ToastProvider>
          <Suspense fallback={<HeaderFallback />}>
            <Header />
          </Suspense>
          <main className="flex-1">{children}</main>
          <footer className="mx-auto w-full max-w-6xl px-4 py-10 text-center text-xs text-ink-400 sm:px-6">
            {APP_NAME} ·{" "}
            <Link href="/how-it-works" className="underline hover:text-ink-600">
              How it works
            </Link>{" "}
            · Events from Funcheap SF, Eventbrite, DoTheBay, SF Station, Ticketmaster &amp; EDMTrain.
            Always check the organizer&apos;s site for final details.
          </footer>
        </ToastProvider>
      </body>
    </html>
  );
}
