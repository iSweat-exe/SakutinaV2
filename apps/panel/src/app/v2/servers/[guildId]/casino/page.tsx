import type { Metadata } from "next";
import { Suspense } from "react";
import { GuildPageFallback } from "@/v2/guild-page";
import { CasinoData } from "./casino-data";

export const metadata: Metadata = { title: "Casino" };

export default function CasinoPage({ params }: PageProps<"/v2/servers/[guildId]/casino">) {
  return (
    <Suspense fallback={<GuildPageFallback />}>
      <CasinoData params={params} />
    </Suspense>
  );
}
