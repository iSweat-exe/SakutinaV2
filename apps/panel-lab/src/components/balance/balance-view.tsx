"use client";

import { useState } from "react";
import { Person } from "@/components/dashboard/person";
import { CountUp } from "@/components/dashboard/count-up";
import { CirculationChart } from "@/components/balance/circulation-chart";
import { PayOutForm } from "@/components/balance/pay-out-form";
import { RulesPanel } from "@/components/balance/rules-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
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

const FUNDS = [
  { key: "reserve", label: "Reserve", hint: "Pays salaries and interest, collects taxes" },
  { key: "casino", label: "Casino", hint: "Pays winnings, sets the share price" },
  { key: "jackpot", label: "Jackpot", hint: "5% of casino losses, won with three 7s" },
  { key: "moneySupply", label: "Money supply", hint: "Launch grant plus one grant per new member" },
] as const;

/** L'économie en trois onglets : le panorama, la réserve (avec son versement), les règles. */
export function BalanceView({ guildId, economy, treasury }: Readonly<{ guildId: string; economy: Economy; treasury: Treasury }>) {
  const unit = economy.rules.currencyName;
  const change = sinceYesterday(economy.circulation);
  const now = new Date(treasury.generatedAt);
  const [paying, setPaying] = useState(false);

  return (
    <Tabs defaultValue="overview" className="gap-4">
      <TabsList>
        <TabsTrigger value="overview">Overview</TabsTrigger>
        <TabsTrigger value="reserve">Reserve</TabsTrigger>
        <TabsTrigger value="rules">Rules</TabsTrigger>
      </TabsList>

      <TabsContent value="overview" className="flex flex-col gap-4">
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <Card className="gap-5">
            <CardHeader className="flex flex-row items-start justify-between gap-4">
              <div className="flex flex-col gap-1">
                <CardDescription>{unit} in circulation</CardDescription>
                <div className="flex items-baseline gap-3">
                  <CountUp value={economy.coinsTotal} className="font-display text-4xl font-semibold tracking-tight tabular-nums" />
                  {change === null ? null : (
                    <span className={cn("text-sm font-medium tabular-nums", change > 0 && "text-success", change < 0 && "text-danger", change === 0 && "text-muted-foreground")}>
                      {change > 0 ? "▲ +" : change < 0 ? "▼ −" : "± "}
                      {Math.abs(change)}% <span className="font-normal text-muted-foreground">vs yesterday</span>
                    </span>
                  )}
                </div>
              </div>
            </CardHeader>
            <CardContent className="flex flex-col gap-5">
              <CirculationChart circulation={economy.circulation} unit={unit} />
              <dl className="grid grid-cols-2 gap-y-4 border-t pt-4 sm:grid-cols-4 sm:divide-x">
                {[
                  ["Holders", number(economy.holders)],
                  ["Average balance", short(economy.average)],
                  ["Earned, 24 h", short(economy.earned24h)],
                  ["Spent, 24 h", short(economy.spent24h)],
                ].map(([label, value]) => (
                  <div key={label} className="flex flex-col gap-0.5 sm:px-4 sm:first:pl-0">
                    <dt className="text-sm text-muted-foreground">{label}</dt>
                    <dd className="font-display text-xl font-semibold tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>

          <Card className="gap-0 py-0">
            <CardHeader className="border-b py-4">
              <CardTitle>Funds</CardTitle>
              <CardDescription>Where the server&apos;s own money sits.</CardDescription>
            </CardHeader>
            <ul className="divide-y">
              {FUNDS.map((fund) => (
                <li key={fund.key} className="flex items-center justify-between gap-4 px-5 py-3.5">
                  <div className="flex min-w-0 flex-col">
                    <span className="text-sm font-medium">{fund.label}</span>
                    <span className="text-sm text-muted-foreground">{fund.hint}</span>
                  </div>
                  <span className="font-display text-lg font-semibold tabular-nums" title={number(economy.pools[fund.key])}>
                    {short(economy.pools[fund.key])}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Top holders</CardTitle>
            <CardDescription>Wallet and bank together, with their share of the coins in circulation.</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">#</TableHead>
                  <TableHead>Member</TableHead>
                  <TableHead className="text-right">Balance</TableHead>
                  <TableHead className="w-32 text-right">Share</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {economy.top.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center text-muted-foreground">
                      Nobody holds {unit.toLowerCase()} yet.
                    </TableCell>
                  </TableRow>
                ) : (
                  economy.top.map((holder, index) => (
                    <TableRow key={holder.memberId}>
                      <TableCell className="text-muted-foreground tabular-nums">{index + 1}</TableCell>
                      <TableCell>
                        <Person name={holder.name ?? `Member …${holder.memberId.slice(-6)}`} avatarUrl={memberAvatarUrl(holder.memberId, holder.avatar)} />
                      </TableCell>
                      <TableCell className="text-right tabular-nums" title={number(holder.coins)}>
                        {short(holder.coins)}
                      </TableCell>
                      <TableCell className="text-right text-muted-foreground tabular-nums">{economy.coinsTotal > 0 ? ((holder.coins / economy.coinsTotal) * 100).toFixed(1) : "0.0"}%</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="reserve" className="flex flex-col gap-4">
        <Card>
          <CardHeader className="flex flex-col items-start gap-4 sm:flex-row sm:justify-between">
            <div className="flex flex-col gap-1">
              <CardDescription>In the reserve</CardDescription>
              <CountUp value={treasury.balance} className="font-display text-3xl font-semibold tracking-tight tabular-nums" />
              <p className="text-sm text-muted-foreground">
                Last 24 h: <span className="text-success">+{short(treasury.in24h)}</span> in, <span>−{short(treasury.out24h)}</span> out.
              </p>
            </div>
            <Button onClick={() => setPaying(true)}>Pay out</Button>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Movements</CardTitle>
            <CardDescription>Salaries, taxes, casino results and pay outs.</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Type</TableHead>
                  <TableHead>Member</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead className="text-right">When</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {treasury.recent.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center text-muted-foreground">
                      Nothing yet.
                    </TableCell>
                  </TableRow>
                ) : (
                  treasury.recent.map((movement) => (
                    <TableRow key={movement.id}>
                      <TableCell>
                        {describeMovement(movement.reason)}
                        {movement.note ? <span className="text-muted-foreground"> · {movement.note}</span> : null}
                      </TableCell>
                      <TableCell>
                        {movement.memberId ? (
                          <Person name={movement.memberName ?? `Member …${movement.memberId.slice(-4)}`} avatarUrl={memberAvatarUrl(movement.memberId, movement.memberAvatar)} />
                        ) : (
                          <span className="text-muted-foreground">Server</span>
                        )}
                      </TableCell>
                      <TableCell className={cn("text-right tabular-nums", movement.amount > 0 ? "text-success" : "text-muted-foreground")} title={number(Math.abs(movement.amount))}>
                        {signed(movement.amount)}
                      </TableCell>
                      <TableCell className="text-right text-muted-foreground">{timeAgo(new Date(movement.createdAt), now)}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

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
