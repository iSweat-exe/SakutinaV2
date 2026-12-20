import type { Metadata } from "next";
import { Suspense } from "react";
import { GuildPageFallback } from "@/v2/guild-page";
import { AchievementsData } from "./achievements-data";

export const metadata: Metadata = { title: "Achievements" };

export default function AchievementsPage({ params }: PageProps<"/v2/servers/[guildId]/achievements">) {
  return (
    <Suspense fallback={<GuildPageFallback />}>
      <AchievementsData params={params} />
    </Suspense>
  );
}
