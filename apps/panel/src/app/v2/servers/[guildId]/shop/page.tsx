import type { Metadata } from "next";
import { Suspense } from "react";
import { GuildPageFallback } from "@/v2/guild-page";
import { ShopData } from "./shop-data";

export const metadata: Metadata = { title: "Shop" };

export default function ShopPage({ params }: PageProps<"/v2/servers/[guildId]/shop">) {
  return (
    <Suspense fallback={<GuildPageFallback />}>
      <ShopData params={params} />
    </Suspense>
  );
}
