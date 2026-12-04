import type { Metadata } from "next";
import { Suspense } from "react";
import { MarketData, MarketDataFallback } from "@/components/market/market-data";
import { PageMain } from "@/components/shell/page-main";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = { title: "Market" };

export default function MarketPage({ params }: PageProps<"/servers/[guildId]/manage/market">) {
  return (
    <PageMain>
      <PageHeader title="Market" description="The Casino share follows the casino account; the Nasdaq 100 share follows the real market. Members trade both in Discord." />
      <Suspense fallback={<MarketDataFallback />}>
        <MarketData params={params} />
      </Suspense>
    </PageMain>
  );
}
