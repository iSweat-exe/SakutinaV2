import type { Metadata } from "next";
import { Article } from "@/components/docs/article";
import { privacySummary } from "@/content/docs/legal";

export const metadata: Metadata = { title: privacySummary.title, description: privacySummary.summary };

export default function PrivacyPage() {
  return <Article page={privacySummary} />;
}
