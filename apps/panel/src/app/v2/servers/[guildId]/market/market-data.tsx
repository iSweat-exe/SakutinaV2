import { KpiStrip, Status } from "@/v2";
import { GuildPage } from "@/v2/guild-page";
import { memberAvatarUrl } from "@/lib/discord-guilds";
import { timeAgo } from "@/lib/format";
import { getMarket } from "@/lib/panel-db/market/market";
import { PERIODS, fillCandles, type Candle, type Period } from "@/lib/panel-db/market/market-schema";
import { getNasdaq, getNasdaqCandles } from "@/lib/panel-db/nasdaq/nasdaq";
import { NASDAQ_TRADE_MAX_AGE_MS, nasdaqChange } from "@/lib/panel-db/nasdaq/nasdaq-schema";
import { MarketView, type NasdaqFigures } from "./market-view";

const n = (value: number) => value.toLocaleString("en-GB");
const compact = (value: number) => new Intl.NumberFormat("en-GB", { notation: "compact", maximumFractionDigits: 1 }).format(value);

async function loadMarket(guildId: string) {
  const [markets, nasdaq, nasdaqHistory] = await Promise.all([
    Promise.all(PERIODS.map((period) => getMarket(guildId, period))),
    // Secondary: the Casino share still shows if the Nasdaq quote or its chart cannot load.
    getNasdaq(guildId).catch(() => null),
    Promise.all(PERIODS.map((period) => getNasdaqCandles(guildId, period))).catch(() => null),
  ]);
  const latest = markets[markets.length - 1]!;
  const now = Date.parse(latest.generatedAt);
  const candles = Object.fromEntries(
    markets.map((market) => [market.period, fillCandles(market.candles, market.period, now, latest.priceCents)]),
  ) as Record<Period, Candle[]>;
  // Without a quote read yet there is nothing to draw (a flat line would pass for a real price).
  const nasdaqCandles =
    nasdaq?.priceCents && nasdaqHistory
      ? (Object.fromEntries(
          nasdaqHistory.map((history) => [history.period, fillCandles(history.candles, history.period, now, nasdaq.priceCents!)]),
        ) as Record<Period, Candle[]>)
      : null;

  return { market: latest, candles, nasdaq, nasdaqCandles, now };
}

/** The Casino share and the Nasdaq 100 share (read-only). Reads cookies: render it inside <Suspense>. */
export function MarketData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  return (
    <GuildPage
      params={params}
      title="Market"
      load={loadMarket}
      description={(serverName) => `${serverName} · Shares priced and traded on the server`}
      actions={({ market }) => (market.opened ? null : <Status tone="warn">Casino account not opened yet</Status>)}
    >
      {({ market, candles, nasdaq, nasdaqCandles, now }) => {
        const unit = market.currencyName;
        const biggest = market.holders[0]?.shares ?? 1;
        const change = nasdaq ? nasdaqChange(nasdaq) : null;
        const age = nasdaq?.fetchedAt == null ? null : now - nasdaq.fetchedAt;
        const read = nasdaq?.fetchedAt == null ? "" : `Read ${timeAgo(new Date(nasdaq.fetchedAt), new Date(now))}`;
        const figures: NasdaqFigures | null = nasdaq
          ? {
              symbol: nasdaq.symbol,
              unit,
              price: nasdaq.priceCents === null ? "No quote" : (nasdaq.priceCents / 100).toFixed(2),
              priceNote:
                nasdaq.priceCents === null
                  ? undefined
                  : change === null
                    ? unit
                    : `${change >= 0 ? "+" : "−"}${Math.abs(change).toFixed(2)}% today`,
              source: nasdaq.source ?? "None",
              sourceNote: age === null ? undefined : age > NASDAQ_TRADE_MAX_AGE_MS ? `${read} · trading paused` : read,
              holders: n(nasdaq.holders),
              holdersNote: `${n(nasdaq.sharesHeld)} shares`,
              exposure: n(nasdaq.valueHeld),
            }
          : null;

        return (
          <>
            <KpiStrip
              items={[
                { label: "Share price", value: (market.priceCents / 100).toLocaleString("en-GB"), context: "per share" },
                {
                  label: "Casino account",
                  value: compact(market.fund),
                  context: `${market.weekNet >= 0 ? "+" : "−"}${n(Math.abs(market.weekNet))} since last Sunday`,
                },
                { label: "Jackpot", value: n(market.jackpot), context: "three 7s at slots" },
                { label: "Held by members", value: n(market.shares - market.serverShares), context: `of ${n(market.shares)}` },
              ]}
            />
            <MarketView
              unit={unit}
              candles={candles}
              nasdaqCandles={nasdaqCandles}
              nasdaq={figures}
              holders={market.holders.map((holder) => ({
                id: holder.memberId,
                name: holder.name ?? `Member …${holder.memberId.slice(-6)}`,
                avatarUrl: memberAvatarUrl(holder.memberId, holder.avatar),
                width: (holder.shares / biggest) * 100,
                label: `${n(holder.shares)} · ${((holder.shares / market.shares) * 100).toFixed(1)}%`,
              }))}
            />
          </>
        );
      }}
    </GuildPage>
  );
}
