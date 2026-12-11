import type { Metadata } from "next";
import { PageHeading } from "@/components/shell/page-heading";
import { Suspense } from "react";
import { ProgressionData, ProgressionFallback } from "./progression-data";

export const metadata: Metadata = { title: "XP & levels" };

export default function ProgressionPage({ params }: PageProps<"/servers/[guildId]/progression">) {
  return (
    <div className="flex w-full flex-col gap-4">
      <PageHeading title="XP & levels" />
      <Suspense fallback={<ProgressionFallback />}>
        <ProgressionData params={params} />
      </Suspense>
    </div>
  );
}
