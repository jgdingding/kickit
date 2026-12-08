import type { Metadata } from "next";
import { GuideClient } from "./guide-client";

export const metadata: Metadata = {
  title: "How it works",
  description: "Learn how to mark availability, add local Bay Area events & group ideas, vote, and lock in a hangout plan on Kickit.",
};

export default function HowItWorksPage() {
  return <GuideClient />;
}
