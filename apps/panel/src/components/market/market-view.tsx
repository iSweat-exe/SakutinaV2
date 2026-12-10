"use client";

import { CandleChart } from "@/components/charts/candle-chart";
import { GuildAvatar } from "@/components/servers/guild-avatar";
import { Card, CardTitle } from "@/components/ui/card";
import { StatCard, StatGrid } from "@/components/ui/stat-card";
import { memberAvatarUrl } from "@/lib/discord-guilds";
import { number, short, timeAgo } from "@/lib/format";
import type { Candle, Market, Period } from "@/lib/panel-db/market/market-schema";
import { NASDAQ_TRADE_MAX_AGE_MS, nasdaqChange, type Nasdaq } from "@/lib/panel-db/nasdaq/nasdaq-schema";

/** The Casino share: its price, what backs it, who holds it, and its candlestick chart. */
export function MarketView({
  market,
  candles,
  nasdaq,
  now,
}: Readonly<{ market: Market; candles: Readonly<Record<Period, ReadonlyArray<Candle>>>; nasdaq: Nasdaq | null; now: number }>) {
  const unit = market.currencyName;
  const sold = market.shares - market.serverShares;
  const biggest = market.holders[0]?.shares ?? 1;

  return (
    <>
      <StatGrid>
        <StatCard label="Share price" value={(market.priceCents / 100).toFixed(2)} sub={`${unit} per share: casino account ÷ ${number(market.shares)} shares`} />
        <StatCard label="Casino account" value={short(market.fund)} sub={`${market.weekNet >= 0 ? "+" : "−"}${short(Math.abs(market.weekNet))} since last Sunday`} />
        <StatCard label="Jackpot" value={short(market.jackpot)} sub="Won with three 7s at the slots" />
        <StatCard label="Shares held by members" value={`${number(sold)} / ${number(market.shares)}`} sub="The server sells and buys back the rest" />
      </StatGrid>

      {market.opened ? null : (
        <p className="m-0 text-sm text-muted">The casino account opens the first time the bot uses this server&apos;s economy.</p>
      )}

      <CandleChart title={`CASINO / ${unit.toUpperCase()}`} candles={candles} />

      <Card labelledBy="h-holders" className="gap-3.5 px-5 py-[18px]">
        <CardTitle id="h-holders">Top shareholders</CardTitle>
        {market.holders.length === 0 ? (
          <p className="m-0 text-sm text-muted">Nobody holds Casino shares yet. Members buy them with /market buy.</p>
        ) : (
          <ol className="m-0 flex list-none flex-col gap-3 p-0">
            {market.holders.map((holder, index) => {
              const name = holder.name ?? `Member …${holder.memberId.slice(-6)}`;

              return (
                <li key={holder.memberId} className="flex items-center gap-3">
                  <span className="w-5 flex-none text-[13px] font-semibold text-muted">{index + 1}</span>
                  <GuildAvatar name={name} iconUrl={memberAvatarUrl(holder.memberId, holder.avatar)} size={32} className="border border-[#55555a] bg-selected" />
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <div className="flex justify-between gap-2">
                      <span className="truncate text-sm font-semibold" title={`Discord ID ${holder.memberId}`}>
                        {name}
                      </span>
                      <span className="flex-none text-[13px] text-fg-dim">
                        {number(holder.shares)} {holder.shares === 1 ? "share" : "shares"} · {((holder.shares / market.shares) * 100).toFixed(1)}%
                      </span>
                    </div>
                    <span aria-hidden="true" className="h-[5px] overflow-hidden rounded-[3px] bg-[#2a2a2d]">
                      <span className="block h-full bg-accent" style={{ width: `${Math.round((holder.shares / biggest) * 100)}%` }} />
                    </span>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        <p className="m-0 text-[12.5px] leading-snug text-muted">
          Every Sunday, 20% of the casino&apos;s weekly profit goes to shareholders and 30% to the reserve. Buying and selling costs 1%.
        </p>
      </Card>

      {nasdaq ? <NasdaqCard nasdaq={nasdaq} unit={unit} now={now} /> : null}
    </>
  );
}

/**
 * The Nasdaq-100 share (ETF QQQ): a real quote read by the bot from free sources, not made by the players. Read-only:
 * members trade it in Discord with /market nasdaq-buy and /market nasdaq-sell, the reserve is the counterparty.
 */
function NasdaqCard({ nasdaq, unit, now }: Readonly<{ nasdaq: Nasdaq; unit: string; now: number }>) {
  const change = nasdaqChange(nasdaq);
  const age = nasdaq.fetchedAt === null ? null : now - nasdaq.fetchedAt;
  const read = nasdaq.fetchedAt === null ? "" : `Read ${timeAgo(new Date(nasdaq.fetchedAt), new Date(now)).replace("just now", "just now")}`;
  const stale = age !== null && age > NASDAQ_TRADE_MAX_AGE_MS;

  return (
    <section aria-labelledby="h-nasdaq" className="flex flex-col gap-4">
      <h2 id="h-nasdaq" className="m-0 text-base font-semibold text-white">
        Nasdaq 100 share
      </h2>
      <StatGrid>
        <StatCard
          label="Share price"
          value={nasdaq.priceCents === null ? "No quote yet" : (nasdaq.priceCents / 100).toFixed(2)}
          sub={
            nasdaq.priceCents === null
              ? "The bot has not read the market yet"
              : `${unit} per share (1 ${unit.replace(/s$/, "")} = 1 US dollar)${change === null ? "" : `, ${change >= 0 ? "+" : "−"}${Math.abs(change).toFixed(2)}% on the day`}`
          }
        />
        <StatCard
          label="Source"
          value={nasdaq.source ?? "None"}
          sub={age === null ? "Yahoo, Nasdaq.com, then Stooq" : stale ? `${read}: trading is closed until a fresh quote` : read}
        />
        <StatCard label="Members holding" value={number(nasdaq.holders)} sub={`${number(nasdaq.sharesHeld)} ${nasdaq.symbol} shares in total`} />
        <StatCard label="Reserve exposure" value={short(nasdaq.valueHeld)} sub="What the reserve would pay if every share were sold at this price" />
      </StatGrid>
      <p className="m-0 text-[12.5px] leading-snug text-muted">
        The price is the Nasdaq-100 ETF ({nasdaq.symbol}). The server is the counterparty: money goes through the reserve, which never pays more than 2% of
        its balance per sale. A member holds 50 shares at most; trading costs 1% and stops when the quote is older than 15 minutes.
      </p>
    </section>
  );
}
