import type { Metadata } from "next";
import { Suspense } from "react";
import { HistoryData, HistoryFallback } from "./history-data";

export const metadata: Metadata = { title: "Member history" };

export default function HistoryPage({ params, searchParams }: PageProps<"/servers/[guildId]/history">) {
  return (
    <div className="flex w-full flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">Member history</h1>
      <Suspense fallback={<HistoryFallback />}>
        <HistoryData params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
