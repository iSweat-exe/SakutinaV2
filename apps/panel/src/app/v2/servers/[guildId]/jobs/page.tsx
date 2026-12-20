import type { Metadata } from "next";
import { Suspense } from "react";
import { GuildPageFallback } from "@/v2/guild-page";
import { JobsData } from "./jobs-data";

export const metadata: Metadata = { title: "Jobs" };

export default function JobsPage({ params }: PageProps<"/v2/servers/[guildId]/jobs">) {
  return (
    <Suspense fallback={<GuildPageFallback />}>
      <JobsData params={params} />
    </Suspense>
  );
}
