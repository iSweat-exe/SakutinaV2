import type { Metadata } from "next";
import { Suspense } from "react";
import { GuildPageFallback } from "@/v2/guild-page";
import { HistoryData } from "./history-data";

export const metadata: Metadata = { title: "Member history" };

export default function HistoryPage({ params, searchParams }: PageProps<"/v2/servers/[guildId]/history">) {
  return (
    <Suspense fallback={<GuildPageFallback />}>
      <HistoryData params={params} searchParams={searchParams} />
    </Suspense>
  );
}
