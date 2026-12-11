"use client";

import { useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChartLine,
  Star,
  TrendingUp,
  Users,
  Wallet,
  Zap,
  Package,
  Sparkles,
  History,
  SlidersHorizontal,
  type IconComponent,
} from "runeicons-react";
import { Empty } from "@/components/kit/empty";
import { IconTile } from "@/components/kit/icon-tile";
import { Section } from "@/components/kit/section";
import { StatTiles } from "@/components/kit/stat-tiles";
import { TINT, type Tint } from "@/components/kit/tint";
import { Person } from "@/components/dashboard/person";
import { CountUp } from "@/components/dashboard/count-up";
import { CirculationChart } from "@/components/balance/circulation-chart";
import { PayOutForm } from "@/components/balance/pay-out-form";
import { RulesPanel } from "@/components/balance/rules-card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { memberAvatarUrl } from "@/lib/discord-guilds";
import { number, short, signed, timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Economy } from "@/lib/panel-db/economy/economy-schema";
import { describeMovement, type Treasury } from "@/lib/panel-db/treasury/treasury-schema";

/** Variation des pièces en circulation depuis la veille, en %, ou null s'il n'y a rien à comparer. */
function sinceYesterday(circulation: Economy["circulation"]): number | null {
  const today = circulation[circulation.length - 1]?.coins ?? 0;
  const yesterday = circulation[circulation.length - 2]?.coins;
  return yesterday === undefined || yesterday === 0 ? null : Math.round(((today - yesterday) / yesterday) * 1000) / 10;
}

const FUNDS: ReadonlyArray<
  Readonly<{ key: "reserve" | "casino" | "jackpot" | "moneySupply"; label: string; icon: IconComponent; tint: Tint }>
> = [
  { key: "reserve", label: "Reserve", icon: Wallet, tint: "amber" },
  { key: "casino", label: "Casino account", icon: Star, tint: "rose" },
  { key: "jackpot", label: "Jackpot", icon: Sparkles, tint: "violet" },
  { key: "moneySupply", label: "Money supply", icon: Package, tint: "blue" },
];

/** L'économie en trois onglets : le panorama, la réserve (avec son versement), les règles. */
export function BalanceView({ guildId, economy, treasury }: Readonly<{ guildId: string; economy: Economy; treasury: Treasury }>) {
  const unit = economy.rules.currencyName;
  const change = sinceYesterday(economy.circulation);
  const now = new Date(treasury.generatedAt);
  const [paying, setPaying] = useState(false);

  return (
    <Tabs defaultValue="overview" className="gap-4">
      <TabsList>
        <TabsTrigger value="overview">
          <ChartLine size={14} /> Overview
        </TabsTrigger>
        <TabsTrigger value="reserve">
          <Wallet size={14} /> Reserve
        </TabsTrigger>
        <TabsTrigger value="rules">
          <SlidersHorizontal size={14} /> Rules
        </TabsTrigger>
      </TabsList>

      <TabsContent value="overview" className="flex flex-col gap-4">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {FUNDS.map((fund) => (
            <div key={fund.key} className="flex items-center gap-3 rounded-xl border bg-card p-4">
              <IconTile icon={fund.icon} tint={fund.tint} size="lg" />
              <div className="flex min-w-0 flex-col">
                <span className="text-xs text-muted-foreground">{fund.label}</span>
                <span className="font-display text-2xl font-semibold tabular-nums" title={number(economy.pools[fund.key])}>
                  {short(economy.pools[fund.key])}
                </span>
              </div>
            </div>
          ))}
        </div>

        <Section
          icon={TrendingUp}
          tint="green"
          title={`${unit} in circulation`}
          action={
            change === null ? null : (
              <span
                className={cn(
                  "text-sm font-medium tabular-nums",
                  change > 0 && "text-success",
                  change < 0 && "text-danger",
                  change === 0 && "text-muted-foreground",
                )}
              >
                {change > 0 ? "+" : change < 0 ? "−" : "±"}
                {Math.abs(change)}% <span className="font-normal text-muted-foreground">24 h</span>
              </span>
            )
          }
        >
          <div className="flex flex-col gap-4">
            <CountUp value={economy.coinsTotal} className="font-display text-4xl font-semibold tracking-tight tabular-nums" />
            <CirculationChart circulation={economy.circulation} unit={unit} />
          </div>
        </Section>

        <StatTiles
          tiles={[
            { icon: Users, tint: "blue", label: "Holders", value: number(economy.holders) },
            { icon: Wallet, tint: "teal", label: "Average balance", value: short(economy.average) },
            { icon: ArrowDownLeft, tint: "green", label: "Earned, 24 h", value: short(economy.earned24h) },
            { icon: ArrowUpRight, tint: "rose", label: "Spent, 24 h", value: short(economy.spent24h) },
          ]}
        />

        <Section icon={Star} tint="amber" title="Top holders" flush>
          {economy.top.length === 0 ? (
            <Empty icon={Wallet} tint="amber" title={`Nobody holds ${unit.toLowerCase()} yet`} />
          ) : (
            <ol className="divide-y">
              {economy.top.map((holder, index) => {
                const share = economy.coinsTotal > 0 ? (holder.coins / economy.coinsTotal) * 100 : 0;

                return (
                  <li key={holder.memberId} className="grid grid-cols-[2rem_minmax(0,1fr)_6rem_10rem] items-center gap-3 px-4 py-2.5">
                    <span
                      className={cn(
                        "grid size-6 place-items-center rounded-full text-xs font-semibold tabular-nums",
                        index < 3 ? TINT[index === 0 ? "amber" : index === 1 ? "neutral" : "rose"].tile : "text-muted-foreground",
                      )}
                    >
                      {index + 1}
                    </span>
                    <Person
                      name={holder.name ?? `Member …${holder.memberId.slice(-6)}`}
                      avatarUrl={memberAvatarUrl(holder.memberId, holder.avatar)}
                    />
                    <span className="text-right text-sm font-medium tabular-nums" title={number(holder.coins)}>
                      {short(holder.coins)}
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                        <span className="block h-full rounded-full bg-tint-amber" style={{ width: `${Math.min(100, share * 4)}%` }} />
                      </span>
                      <span className="w-10 text-right text-xs text-muted-foreground tabular-nums">{share.toFixed(1)}%</span>
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
        </Section>
      </TabsContent>

      <TabsContent value="reserve" className="flex flex-col gap-4">
        <div className="flex flex-col gap-4 rounded-xl border bg-card p-4 sm:flex-row sm:items-center">
          <IconTile icon={Wallet} tint="amber" size="lg" />
          <div className="flex flex-1 flex-col">
            <span className="text-xs text-muted-foreground">In the reserve</span>
            <CountUp value={treasury.balance} className="font-display text-3xl font-semibold tracking-tight tabular-nums" />
          </div>
          <div className="flex gap-6 text-sm tabular-nums">
            <span className="flex items-center gap-1.5 text-tint-green">
              <ArrowDownLeft size={16} /> +{short(treasury.in24h)} <span className="text-muted-foreground">in</span>
            </span>
            <span className="flex items-center gap-1.5 text-tint-rose">
              <ArrowUpRight size={16} /> −{short(treasury.out24h)} <span className="text-muted-foreground">out</span>
            </span>
          </div>
          <Button onClick={() => setPaying(true)}>
            <Zap size={16} /> Pay out
          </Button>
        </div>

        <Section icon={History} tint="violet" title="Movements" hint="Last 24 h" flush>
          {treasury.recent.length === 0 ? (
            <Empty icon={History} tint="violet" title="Nothing yet" />
          ) : (
            <ul className="divide-y">
              {treasury.recent.map((movement) => (
                <li key={movement.id} className="flex items-center gap-3 px-4 py-2.5">
                  <IconTile
                    icon={movement.amount > 0 ? ArrowDownLeft : ArrowUpRight}
                    tint={movement.amount > 0 ? "green" : "rose"}
                    size="sm"
                  />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-medium">
                      {describeMovement(movement.reason)}
                      {movement.note ? <span className="font-normal text-muted-foreground"> · {movement.note}</span> : null}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {movement.memberId ? (movement.memberName ?? `Member …${movement.memberId.slice(-4)}`) : "Server"}
                    </span>
                  </div>
                  <span
                    className={cn("text-sm font-medium tabular-nums", movement.amount > 0 ? "text-tint-green" : "text-foreground")}
                    title={number(Math.abs(movement.amount))}
                  >
                    {signed(movement.amount)}
                  </span>
                  <span className="w-20 text-right text-xs text-muted-foreground">{timeAgo(new Date(movement.createdAt), now)}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Dialog open={paying} onOpenChange={setPaying}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Pay out from the reserve</DialogTitle>
              <DialogDescription>Send {unit.toLowerCase()} to a member. It is logged with your name.</DialogDescription>
            </DialogHeader>
            <PayOutForm guildId={guildId} balance={treasury.balance} unit={unit} />
          </DialogContent>
        </Dialog>
      </TabsContent>

      <TabsContent value="rules">
        <RulesPanel guildId={guildId} initial={economy.rules} />
      </TabsContent>
    </Tabs>
  );
}
