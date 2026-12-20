import type { Metadata } from "next";
import { Suspense } from "react";
import { GuildPageFallback } from "@/v2/guild-page";
import { PhaethonData } from "./phaethon-data";

export const metadata: Metadata = { title: "Phaethon" };

export default function PhaethonPage({ params }: PageProps<"/v2/servers/[guildId]/phaethon">) {
  return (
    <Suspense fallback={<GuildPageFallback />}>
      <PhaethonData params={params} />
    </Suspense>
  );
}
