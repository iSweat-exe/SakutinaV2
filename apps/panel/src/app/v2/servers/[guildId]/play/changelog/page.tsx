import type { Metadata } from "next";
import { Suspense } from "react";
import { GuildPageFallback } from "@/v2/guild-page";
import { MyChangelogData } from "./my-changelog-data";

export const metadata: Metadata = { title: "What's new" };

export default function MyChangelogPage({ params, searchParams }: PageProps<"/v2/servers/[guildId]/play/changelog">) {
  return (
    <Suspense fallback={<GuildPageFallback />}>
      <MyChangelogData params={params} searchParams={searchParams} />
    </Suspense>
  );
}
