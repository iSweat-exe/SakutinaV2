import type { Metadata } from "next";
import { PageHeading } from "@/components/shell/page-heading";
import { Suspense } from "react";
import { ActivityData, ActivityFallback } from "./activity-data";

export const metadata: Metadata = { title: "Activity" };

export default function ActivityPage({ params }: PageProps<"/servers/[guildId]/activity">) {
  return (
    <div className="flex w-full flex-col gap-4">
      <PageHeading title="Activity" />
      <Suspense fallback={<ActivityFallback />}>
        <ActivityData params={params} />
      </Suspense>
    </div>
  );
}
