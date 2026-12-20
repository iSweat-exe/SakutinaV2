import type { Metadata } from "next";
import { Suspense } from "react";
import { GuildPageFallback } from "@/v2/guild-page";
import { AntiRaidData } from "./anti-raid-data";

export const metadata: Metadata = { title: "Anti-Raid" };

export default function AntiRaidPage({ params }: PageProps<"/v2/servers/[guildId]/anti-raid">) {
  return (
    <Suspense fallback={<GuildPageFallback />}>
      <AntiRaidData params={params} />
    </Suspense>
  );
}
