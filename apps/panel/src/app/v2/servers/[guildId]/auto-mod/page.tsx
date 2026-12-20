import type { Metadata } from "next";
import { Suspense } from "react";
import { GuildPageFallback } from "@/v2/guild-page";
import { AutomodData } from "./automod-data";

export const metadata: Metadata = { title: "Auto-Mod" };

export default function AutoModPage({ params }: PageProps<"/v2/servers/[guildId]/auto-mod">) {
  return (
    <Suspense fallback={<GuildPageFallback />}>
      <AutomodData params={params} />
    </Suspense>
  );
}
