import type { Metadata } from "next";
import { PageHeading } from "@/components/shell/page-heading";
import { Suspense } from "react";
import { HistoryData, HistoryFallback } from "./history-data";

export const metadata: Metadata = { title: "Member history" };

export default function HistoryPage({ params, searchParams }: PageProps<"/servers/[guildId]/history">) {
  return (
    <div className="flex w-full flex-col gap-4">
      <PageHeading title="Member history" />
      <Suspense fallback={<HistoryFallback />}>
        <HistoryData params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
