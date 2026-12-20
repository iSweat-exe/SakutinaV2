import type { Metadata } from "next";
import { Suspense } from "react";
import { GuildPageFallback } from "@/v2/guild-page";
import { ActivityData } from "./activity-data";

export const metadata: Metadata = { title: "Activity" };

export default function ActivityPage({ params }: PageProps<"/v2/servers/[guildId]/activity">) {
  return (
    <Suspense fallback={<GuildPageFallback />}>
      <ActivityData params={params} />
    </Suspense>
  );
}
