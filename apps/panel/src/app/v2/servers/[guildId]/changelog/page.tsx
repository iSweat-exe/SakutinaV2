import type { Metadata } from "next";
import { Suspense } from "react";
import { GuildPageFallback } from "@/v2/guild-page";
import { ChangelogData } from "./changelog-data";

export const metadata: Metadata = { title: "Changelog" };

export default function ChangelogPage({ params, searchParams }: PageProps<"/v2/servers/[guildId]/changelog">) {
  return (
    <Suspense fallback={<GuildPageFallback />}>
      <ChangelogData params={params} searchParams={searchParams} />
    </Suspense>
  );
}
