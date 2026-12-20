import type { Metadata } from "next";
import { Suspense } from "react";
import { GuildPageFallback } from "@/v2/guild-page";
import { MyQuestsData } from "./my-quests-data";

export const metadata: Metadata = { title: "My quests" };

export default function MyQuestsPage({ params }: PageProps<"/v2/servers/[guildId]/play/quests">) {
  return (
    <Suspense fallback={<GuildPageFallback />}>
      <MyQuestsData params={params} />
    </Suspense>
  );
}
