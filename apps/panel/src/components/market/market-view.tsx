import { Person } from "@/components/dashboard/person";
import { CountUp } from "@/components/dashboard/count-up";
import { StatTiles } from "@/components/kit/stat-tiles";
import { ChartLine, Star, TrendingUp, Users, Wallet } from "runeicons-react";

import { Empty } from "@/components/kit/empty";
import { Status } from "@/components/kit/status";
import { Section } from "@/components/kit/section";
import { Progress } from "@/components/ui/progress";
import { memberAvatarUrl } from "@/lib/discord-guilds";
import { number, timeAgo } from "@/lib/format";
import type { Candle, Market, Period } from "@/lib/panel-db/market/market-schema";
import { NASDAQ_TRADE_MAX_AGE_MS, nasdaqChange, type Nasdaq } from "@/lib/panel-db/nasdaq/nasdaq-schema";
import { CandleChart } from "./candle-chart";

function NasdaqCard({ nasdaq, unit, now }: Readonly<{ nasdaq: Nasdaq; unit: string; now: number }>) {
  const change = nasdaqChange(nasdaq);
  const age = nasdaq.fetchedAt === null ? null : now - nasdaq.fetchedAt;
  const read = nasdaq.fetchedAt === null ? "" : `Read ${timeAgo(new Date(nasdaq.fetchedAt), new Date(now))}`;
  const stale = age !== null && age > NASDAQ_TRADE_MAX_AGE_MS;

  return (
    <Section icon={ChartLine} tint="blue" title="Nasdaq 100 share" hint={`${nasdaq.symbol} · read by the bot`}>
      <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            label: "Share price",
            value: nasdaq.priceCents === null ? "No quote" : (nasdaq.priceCents / 100).toFixed(2),
            note:
              nasdaq.priceCents === null
                ? undefined
                : change === null
                  ? unit
                  : `${change >= 0 ? "+" : "−"}${Math.abs(change).toFixed(2)}% today`,
            tint: change !== null && change < 0 ? "text-tint-rose" : "text-tint-green",
          },
          {
            label: "Source",
            value: nasdaq.source ?? "None",
            note: age === null ? undefined : stale ? `${read} · trading paused` : read,
            tint: stale ? "text-tint-amber" : "",
          },
          { label: "Members holding", value: number(nasdaq.holders), note: `${number(nasdaq.sharesHeld)} shares`, tint: "" },
          { label: "Reserve exposure", value: number(nasdaq.valueHeld), note: unit, tint: "" },
        ].map((item) => (
          <div key={item.label} className="flex flex-col gap-0.5 rounded-lg bg-muted/50 p-3">
            <dt className="text-xs text-muted-foreground">{item.label}</dt>
            <dd className="font-display text-xl font-semibold tabular-nums">{item.value}</dd>
            {item.note ? <span className={`text-xs ${item.tint || "text-muted-foreground"}`}>{item.note}</span> : null}
          </div>
        ))}
      </dl>
    </Section>
  );
}

export function MarketView({
  market,
  candles,
  nasdaq,
  nasdaqCandles,
  now,
}: Readonly<{
  market: Market;
  candles: Readonly<Record<Period, ReadonlyArray<Candle>>>;
  nasdaq: Nasdaq | null;
  nasdaqCandles: Readonly<Record<Period, ReadonlyArray<Candle>>> | null;
  now: number;
}>) {
  const unit = market.currencyName;
  const sold = market.shares - market.serverShares;
  const biggest = market.holders[0]?.shares ?? 1;

  return (
    <>
      <StatTiles
        tiles={[
          { icon: TrendingUp, tint: "green", label: "Share price", value: <CountUp value={market.priceCents / 100} />, note: "per share" },
          {
            icon: Wallet,
            tint: "amber",
            label: "Casino account",
            value: <CountUp value={market.fund} />,
            note: `${market.weekNet >= 0 ? "+" : "−"}${number(Math.abs(market.weekNet))} since last Sunday`,
          },
          { icon: Star, tint: "rose", label: "Jackpot", value: <CountUp value={market.jackpot} />, note: "three 7s at slots" },
          { icon: Users, tint: "blue", label: "Held by members", value: <CountUp value={sold} />, note: `of ${number(market.shares)}` },
        ]}
      />
      {market.opened ? null : (
        <Status tint="amber" dot className="self-start">
          Casino account not opened yet
        </Status>
      )}
      <CandleChart title={`CASINO / ${unit.toUpperCase()}`} candles={candles} />
      <Section icon={Users} tint="violet" title="Top shareholders" hint="20% of weekly profit to holders, 30% to reserve · 1% fee">
        {market.holders.length === 0 ? (
          <Empty icon={Users} tint="violet" title="No shareholders yet" hint="Members buy with /market buy." />
        ) : (
          <ol className="flex flex-col gap-3">
            {market.holders.map((holder, index) => (
              <li
                key={holder.memberId}
                className="grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-center gap-3 sm:grid-cols-[1.5rem_minmax(0,1fr)_8rem_10rem]"
              >
                <span className="text-sm text-muted-foreground tabular-nums">{index + 1}</span>
                <Person
                  name={holder.name ?? `Member …${holder.memberId.slice(-6)}`}
                  avatarUrl={memberAvatarUrl(holder.memberId, holder.avatar)}
                />
                <Progress value={(holder.shares / biggest) * 100} className="hidden sm:block" />
                <span className="text-right text-sm tabular-nums text-muted-foreground">
                  {number(holder.shares)} · {((holder.shares / market.shares) * 100).toFixed(1)}%
                </span>
              </li>
            ))}
          </ol>
        )}
      </Section>
      {nasdaq ? <NasdaqCard nasdaq={nasdaq} unit={unit} now={now} /> : null}
      {nasdaq && nasdaqCandles ? (
        <CandleChart title={`NASDAQ 100 (${nasdaq.symbol}) / ${unit.toUpperCase()}`} candles={nasdaqCandles} />
      ) : null}
    </>
  );
}
