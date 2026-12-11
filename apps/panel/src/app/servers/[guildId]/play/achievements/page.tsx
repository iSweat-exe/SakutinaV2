import type { Metadata } from "next";
import { PageHeading } from "@/components/shell/page-heading";
import { Suspense } from "react";
import { MyAchievementsData, MyAchievementsFallback } from "./my-achievements-data";

export const metadata: Metadata = { title: "My achievements" };

export default function MyAchievementsPage({ params }: PageProps<"/servers/[guildId]/play/achievements">) {
  return (
    <div className="flex w-full flex-col gap-4">
      <PageHeading title="My achievements" />
      <Suspense fallback={<MyAchievementsFallback />}>
        <MyAchievementsData params={params} />
      </Suspense>
    </div>
  );
}
