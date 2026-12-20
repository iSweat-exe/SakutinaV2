import type { Metadata } from "next";
import { Suspense } from "react";
import { GuildPageFallback } from "@/v2/guild-page";
import { QuestsData } from "./quests-data";

export const metadata: Metadata = { title: "Quests" };

export default function QuestsPage({ params }: PageProps<"/v2/servers/[guildId]/quests">) {
  return (
    <Suspense fallback={<GuildPageFallback />}>
      <QuestsData params={params} />
    </Suspense>
  );
}
