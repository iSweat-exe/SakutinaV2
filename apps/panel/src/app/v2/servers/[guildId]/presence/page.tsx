import type { Metadata } from "next";
import { Suspense } from "react";
import { GuildPageFallback } from "@/v2";
import { PresenceData } from "./presence-data";

export const metadata: Metadata = { title: "Presence" };

export default function PresencePage({ params }: PageProps<"/v2/servers/[guildId]/presence">) {
  return (
    <Suspense fallback={<GuildPageFallback />}>
      <PresenceData params={params} />
    </Suspense>
  );
}
