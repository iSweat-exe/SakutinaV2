import type { Metadata } from "next";
import { Suspense } from "react";
import { GuildPageFallback } from "@/v2/guild-page";
import { ModerationData } from "./moderation-data";

export const metadata: Metadata = { title: "Moderation" };

export default function ModerationPage({ params }: PageProps<"/v2/servers/[guildId]/moderation">) {
  return (
    <Suspense fallback={<GuildPageFallback />}>
      <ModerationData params={params} />
    </Suspense>
  );
}
