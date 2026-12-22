import type { Metadata } from "next";
import { Article } from "@/components/docs/article";
import { legalNotice } from "@/content/docs/legal";

export const metadata: Metadata = { title: legalNotice.title, description: legalNotice.summary };

export default function LegalNoticePage() {
  return <Article page={legalNotice} />;
}
