import { Person } from "@/components/dashboard/person";
import { StatStrip } from "@/components/dashboard/stat-strip";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
    <Card>
      <CardHeader>
        <CardTitle>Nasdaq 100 share</CardTitle>
        <CardDescription>
          The price is the Nasdaq-100 ETF ({nasdaq.symbol}), read by the bot, not made by the players. The reserve is the counterparty and never pays more than 2% of its balance per sale. A member holds 50 shares at most; trading costs 1% and stops when the quote is older than 15 minutes.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div>
            <dt className="text-sm text-muted-foreground">Share price</dt>
            <dd className="font-display text-2xl font-semibold tabular-nums">{nasdaq.priceCents === null ? "No quote yet" : (nasdaq.priceCents / 100).toFixed(2)}</dd>
            <p className="text-sm text-muted-foreground">{nasdaq.priceCents === null ? "The bot has not read the market yet" : `${unit} per share${change === null ? "" : `, ${change >= 0 ? "+" : "−"}${Math.abs(change).toFixed(2)}% on the day`}`}</p>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">Source</dt>
            <dd className="font-display text-2xl font-semibold">{nasdaq.source ?? "None"}</dd>
            <p className="text-sm text-muted-foreground">{age === null ? "Yahoo, Nasdaq.com, then Stooq" : stale ? `${read}: trading is closed until a fresh quote` : read}</p>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">Members holding</dt>
            <dd className="font-display text-2xl font-semibold tabular-nums">{number(nasdaq.holders)}</dd>
            <p className="text-sm text-muted-foreground">
              {number(nasdaq.sharesHeld)} {nasdaq.symbol} shares in total
            </p>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">Reserve exposure</dt>
            <dd className="font-display text-2xl font-semibold tabular-nums">{number(nasdaq.valueHeld)}</dd>
            <p className="text-sm text-muted-foreground">What the reserve would pay if every share were sold now</p>
          </div>
        </dl>
      </CardContent>
    </Card>
  );
}

export function MarketView({ market, candles, nasdaq, now }: Readonly<{ market: Market; candles: Readonly<Record<Period, ReadonlyArray<Candle>>>; nasdaq: Nasdaq | null; now: number }>) {
  const unit = market.currencyName;
  const sold = market.shares - market.serverShares;
  const biggest = market.holders[0]?.shares ?? 1;

  return (
    <>
      <StatStrip
        stats={[
          { label: "Share price", value: market.priceCents / 100, note: `Exactly ${(market.priceCents / 100).toFixed(2)} ${unit} per share: casino account ÷ ${number(market.shares)}` },
          { label: "Casino account", value: market.fund, note: `${market.weekNet >= 0 ? "+" : "−"}${number(Math.abs(market.weekNet))} since last Sunday` },
          { label: "Jackpot", value: market.jackpot, note: "Won with three 7s at the slots" },
          { label: "Shares held by members", value: sold, note: `of ${number(market.shares)}; the server sells and buys back the rest` },
        ]}
      />
      {market.opened ? null : <p className="text-sm text-muted-foreground">The casino account opens the first time the bot uses this server&apos;s economy.</p>}
      <CandleChart title={`CASINO / ${unit.toUpperCase()}`} candles={candles} />
      <Card>
        <CardHeader>
          <CardTitle>Top shareholders</CardTitle>
          <CardDescription>Every Sunday, 20% of the casino&apos;s weekly profit goes to shareholders and 30% to the reserve. Buying and selling costs 1%.</CardDescription>
        </CardHeader>
        <CardContent>
          {market.holders.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nobody holds Casino shares yet. Members buy them with /market buy.</p>
          ) : (
            <ol className="flex flex-col gap-3">
              {market.holders.map((holder, index) => (
                <li key={holder.memberId} className="grid grid-cols-[1.5rem_minmax(0,1fr)_8rem_10rem] items-center gap-3">
                  <span className="text-sm text-muted-foreground tabular-nums">{index + 1}</span>
                  <Person name={holder.name ?? `Member …${holder.memberId.slice(-6)}`} avatarUrl={memberAvatarUrl(holder.memberId, holder.avatar)} />
                  <Progress value={(holder.shares / biggest) * 100} />
                  <span className="text-right text-sm tabular-nums text-muted-foreground">
                    {number(holder.shares)} {holder.shares === 1 ? "share" : "shares"} · {((holder.shares / market.shares) * 100).toFixed(1)}%
                  </span>
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>
      {nasdaq ? <NasdaqCard nasdaq={nasdaq} unit={unit} now={now} /> : null}
    </>
  );
}
