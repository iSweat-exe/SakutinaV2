import type { Metadata } from "next";
import { MarketView } from "@/components/market/market-view";
import { PageShell } from "@/components/shell/page-shell";
import { getMarket } from "@/lib/panel-db/market/market";
import { PERIODS, fillCandles, type Candle, type Period } from "@/lib/panel-db/market/market-schema";
import { getNasdaq } from "@/lib/panel-db/nasdaq/nasdaq";

export const metadata: Metadata = { title: "Market" };

export default function MarketPage({ params }: PageProps<"/servers/[guildId]/market">) {
  return (
    <PageShell title="Market" params={params}>
      {async (guildId) => {
        const [markets, nasdaq] = await Promise.all([
          Promise.all(PERIODS.map((period) => getMarket(guildId, period))),
          // Secondary: the Casino share still shows if the Nasdaq card cannot load.
          getNasdaq(guildId).catch(() => null),
        ]);
        const latest = markets[markets.length - 1]!;
        const now = Date.parse(latest.generatedAt);
        const candles = Object.fromEntries(
          markets.map((market) => [market.period, fillCandles(market.candles, market.period, now, latest.priceCents)]),
        ) as Record<Period, Candle[]>;

        return <MarketView market={latest} candles={candles} nasdaq={nasdaq} now={now} />;
      }}
    </PageShell>
  );
}
