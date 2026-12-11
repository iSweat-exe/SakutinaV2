import type { Metadata } from "next";
import { PageHeading } from "@/components/shell/page-heading";
import { Suspense } from "react";
import { AchievementsData, AchievementsFallback } from "./achievements-data";

export const metadata: Metadata = { title: "Achievements" };

export default function AchievementsPage({ params }: PageProps<"/servers/[guildId]/achievements">) {
  return (
    <div className="flex w-full flex-col gap-4">
      <PageHeading title="Achievements" />
      <Suspense fallback={<AchievementsFallback />}>
        <AchievementsData params={params} />
      </Suspense>
    </div>
  );
}
