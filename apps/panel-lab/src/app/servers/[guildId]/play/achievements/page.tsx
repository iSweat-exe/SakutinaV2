import type { Metadata } from "next";
import { Suspense } from "react";
import { MyAchievementsData, MyAchievementsFallback } from "./my-achievements-data";

export const metadata: Metadata = { title: "My achievements" };

export default function MyAchievementsPage({ params }: PageProps<"/servers/[guildId]/play/achievements">) {
  return (
    <div className="flex w-full flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">My achievements</h1>
      <Suspense fallback={<MyAchievementsFallback />}>
        <MyAchievementsData params={params} />
      </Suspense>
    </div>
  );
}
