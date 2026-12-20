import type { Metadata } from "next";
import { Suspense } from "react";
import { GuildPageFallback } from "@/v2/guild-page";
import { BalanceData } from "./balance-data";

export const metadata: Metadata = { title: "Balance" };

export default function BalancePage({ params }: PageProps<"/v2/servers/[guildId]/balance">) {
  return (
    <Suspense fallback={<GuildPageFallback />}>
      <BalanceData params={params} />
    </Suspense>
  );
}
