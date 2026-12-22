import type { Metadata } from "next";
import { Article } from "@/components/docs/article";
import { termsOfUse } from "@/content/docs/legal";

export const metadata: Metadata = { title: termsOfUse.title, description: termsOfUse.summary };

export default function TermsPage() {
  return <Article page={termsOfUse} />;
}
