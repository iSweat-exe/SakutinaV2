"use client";

import { useState } from "react";
import { CandleChart } from "@/v2/candle-chart";
import { EmptyState, KpiStrip, Section, Segmented } from "@/v2/primitives";
import type { Candle, Period } from "@/lib/panel-db/market/market-schema";

type Candles = Readonly<Record<Period, ReadonlyArray<Candle>>>;

export interface NasdaqFigures {
  symbol: string;
  unit: string;
  price: string;
  priceNote?: string;
  source: string;
  sourceNote?: string;
  holders: string;
  holdersNote: string;
  exposure: string;
}

export interface HolderRow {
  id: string;
  name: string;
  avatarUrl: string | null;
  /** Share of the biggest holder, 0 to 100. */
  width: number;
  label: string;
}

/** Switches between the Casino share and the Nasdaq 100 share: the chart and what sits under it change together. */
export function MarketView({
  unit,
  candles,
  nasdaqCandles,
  nasdaq,
  holders,
}: Readonly<{
  unit: string;
  candles: Candles;
  nasdaqCandles: Candles | null;
  nasdaq: NasdaqFigures | null;
  holders: readonly HolderRow[];
}>) {
  const [view, setView] = useState<"casino" | "nasdaq">("casino");
  const showNasdaq = view === "nasdaq" && nasdaq !== null;

  return (
    <>
      {nasdaq && (
        <div className="ecseg mkseg">
          <Segmented
            label="Share"
            options={[
              { value: "casino", label: "Casino share" },
              { value: "nasdaq", label: "Nasdaq 100" },
            ]}
            value={view}
            onChange={setView}
          />
        </div>
      )}
      {showNasdaq ? (
        nasdaqCandles ? (
          <CandleChart key="nasdaq" title={`NASDAQ 100 (${nasdaq.symbol}) / ${unit.toUpperCase()}`} candles={nasdaqCandles} />
        ) : (
          <EmptyState icon="chart" title="No quote read yet" hint="The chart appears once the bot has read a Nasdaq price." />
        )
      ) : (
        <CandleChart key="casino" title={`CASINO / ${unit.toUpperCase()}`} candles={candles} />
      )}
      {showNasdaq ? (
        <Section title="Nasdaq 100 share" caption={`${nasdaq.symbol} · read by the bot`}>
          <KpiStrip
            items={[
              { label: "Share price", value: nasdaq.price, context: nasdaq.priceNote },
              { label: "Source", value: nasdaq.source, context: nasdaq.sourceNote },
              { label: "Members holding", value: nasdaq.holders, context: nasdaq.holdersNote },
              { label: "Reserve exposure", value: nasdaq.exposure, context: nasdaq.unit },
            ]}
          />
        </Section>
      ) : (
        <Section title="Top shareholders" caption="20% of weekly profit to holders, 30% to reserve · 1% fee">
          {holders.length === 0 ? (
            <EmptyState icon="users" title="No shareholders yet" hint="Members buy with /market buy." />
          ) : (
            <div>
              {holders.map((holder) => (
                <div className="mkholder" key={holder.id}>
                  <span className="pfp">
                    {holder.avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- Discord CDN avatar, size fixed by the tile
                      <img src={holder.avatarUrl} alt="" />
                    ) : (
                      holder.name.slice(0, 2).toUpperCase()
                    )}
                  </span>
                  <span className="grow">{holder.name}</span>
                  <span className="bhb" aria-hidden="true">
                    <i style={{ width: `${holder.width}%` }} />
                  </span>
                  <span className="amt">{holder.label}</span>
                </div>
              ))}
            </div>
          )}
        </Section>
      )}
    </>
  );
}
