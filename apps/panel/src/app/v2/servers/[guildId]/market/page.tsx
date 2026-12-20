import type { Metadata } from "next";
import { Suspense } from "react";
import { GuildPageFallback } from "@/v2/guild-page";
import { MarketData } from "./market-data";

export const metadata: Metadata = { title: "Market" };

export default function MarketPage({ params }: PageProps<"/v2/servers/[guildId]/market">) {
  return (
    <Suspense fallback={<GuildPageFallback />}>
      <MarketData params={params} />
    </Suspense>
  );
}
