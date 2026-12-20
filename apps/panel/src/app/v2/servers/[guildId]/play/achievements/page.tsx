import type { Metadata } from "next";
import { Suspense } from "react";
import { GuildPageFallback } from "@/v2/guild-page";
import { MyAchievementsData } from "./my-achievements-data";

export const metadata: Metadata = { title: "My achievements" };

export default function MyAchievementsPage({ params }: PageProps<"/v2/servers/[guildId]/play/achievements">) {
  return (
    <Suspense fallback={<GuildPageFallback />}>
      <MyAchievementsData params={params} />
    </Suspense>
  );
}
