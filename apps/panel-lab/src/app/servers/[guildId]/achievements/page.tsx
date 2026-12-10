import type { Metadata } from "next";
import { Suspense } from "react";
import { AchievementsData, AchievementsFallback } from "./achievements-data";

export const metadata: Metadata = { title: "Achievements" };

export default function AchievementsPage({ params }: PageProps<"/servers/[guildId]/achievements">) {
  return (
    <div className="flex w-full flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">Achievements</h1>
      <Suspense fallback={<AchievementsFallback />}>
        <AchievementsData params={params} />
      </Suspense>
    </div>
  );
}
