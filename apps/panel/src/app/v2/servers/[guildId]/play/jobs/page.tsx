import type { Metadata } from "next";
import { Suspense } from "react";
import { GuildPageFallback } from "@/v2/guild-page";
import { MyJobsData } from "./my-jobs-data";

export const metadata: Metadata = { title: "My jobs" };

export default function MyJobsPage({ params }: PageProps<"/v2/servers/[guildId]/play/jobs">) {
  return (
    <Suspense fallback={<GuildPageFallback />}>
      <MyJobsData params={params} />
    </Suspense>
  );
}
