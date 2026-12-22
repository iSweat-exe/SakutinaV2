import type { Metadata } from "next";
import { Suspense } from "react";
import { GuildPageFallback } from "@/v2/guild-page";
import { AntiNukeData } from "./anti-nuke-data";

export const metadata: Metadata = { title: "Anti-Nuke" };

export default function AntiNukePage({ params }: PageProps<"/servers/[guildId]/anti-nuke">) {
  return (
    <Suspense fallback={<GuildPageFallback />}>
      <AntiNukeData params={params} />
    </Suspense>
  );
}
