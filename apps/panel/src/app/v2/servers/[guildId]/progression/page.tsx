import type { Metadata } from "next";
import { Suspense } from "react";
import { GuildPageFallback } from "@/v2/guild-page";
import { ProgressionData } from "./progression-data";

export const metadata: Metadata = { title: "XP & levels" };

export default function ProgressionPage({ params }: PageProps<"/v2/servers/[guildId]/progression">) {
  return (
    <Suspense fallback={<GuildPageFallback />}>
      <ProgressionData params={params} />
    </Suspense>
  );
}
