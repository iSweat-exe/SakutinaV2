import type { Metadata } from "next";
import { Suspense } from "react";
import { GuildPageFallback } from "@/v2/guild-page";
import { CommunityData } from "./community-data";

export const metadata: Metadata = { title: "Community tools" };

export default function CommunityPage({ params }: PageProps<"/v2/servers/[guildId]/community">) {
  return (
    <Suspense fallback={<GuildPageFallback />}>
      <CommunityData params={params} />
    </Suspense>
  );
}
