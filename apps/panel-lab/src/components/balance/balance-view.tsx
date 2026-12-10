import { Person } from "@/components/dashboard/person";
import { StatStrip } from "@/components/dashboard/stat-strip";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { CirculationChart } from "@/components/balance/circulation-chart";
import { RulesCard } from "@/components/balance/rules-card";
import { TreasuryCard } from "@/components/balance/treasury-card";
import { memberAvatarUrl } from "@/lib/discord-guilds";
import { capitalize, number, short } from "@/lib/format";
import type { Economy } from "@/lib/panel-db/economy/economy-schema";
import type { Treasury } from "@/lib/panel-db/treasury/treasury-schema";

/** Variation des pièces en circulation depuis la veille, en %, ou null s'il n'y a rien à comparer. */
function sinceYesterday(circulation: Economy["circulation"]): number | null {
  const today = circulation[circulation.length - 1]?.coins ?? 0;
  const yesterday = circulation[circulation.length - 2]?.coins;
  return yesterday === undefined || yesterday === 0 ? null : Math.round(((today - yesterday) / yesterday) * 100);
}

/** L'économie du serveur telle que la base la rapporte, puis la réserve et les règles. */
export function BalanceView({ guildId, economy, treasury }: Readonly<{ guildId: string; economy: Economy; treasury: Treasury }>) {
  const unit = economy.rules.currencyName;
  const biggest = economy.top[0]?.coins ?? 1;

  return (
    <>
      <StatStrip
        stats={[
          { label: `Total ${unit.toLowerCase()}`, value: economy.coinsTotal, note: "vs yesterday", change: sinceYesterday(economy.circulation) },
          { label: "Average balance", value: economy.average, note: `Across ${short(economy.holders)} ${economy.holders === 1 ? "member" : "members"}` },
          { label: "Earned, last 24 h", value: economy.earned24h, note: "Rewards and payments received" },
          { label: "Spent, last 24 h", value: economy.spent24h, note: "Spent and sent by members" },
        ]}
      />
      <StatStrip
        stats={[
          { label: "Reserve", value: economy.pools.reserve, note: "Pays salaries and interest, collects taxes" },
          { label: "Casino account", value: economy.pools.casino, note: "Pays winnings, sets the share price" },
          { label: "Jackpot", value: economy.pools.jackpot, note: "5% of casino losses, won with three 7s" },
          { label: "Money supply", value: economy.pools.moneySupply, note: "Launch grant plus one grant per new member" },
        ]}
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card>
          <CardHeader>
            <CardTitle>{capitalize(unit)} in circulation</CardTitle>
            <CardDescription>End of day, last {economy.circulation.length} days (UTC).</CardDescription>
          </CardHeader>
          <CardContent>
            <CirculationChart circulation={economy.circulation} unit={unit} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Top holders</CardTitle>
            <CardDescription>Wallet and bank together.</CardDescription>
          </CardHeader>
          <CardContent>
            {economy.top.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nobody holds {unit.toLowerCase()} yet. Balances appear once members use /economy.</p>
            ) : (
              <ol className="flex flex-col gap-3">
                {economy.top.map((holder, index) => (
                  <li key={holder.memberId} className="flex items-center gap-3">
                    <span className="w-4 text-sm text-muted-foreground tabular-nums">{index + 1}</span>
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <Person name={holder.name ?? `Member …${holder.memberId.slice(-6)}`} avatarUrl={memberAvatarUrl(holder.memberId, holder.avatar)} />
                        <span className="text-muted-foreground tabular-nums" title={`${number(holder.coins)} ${unit}`}>
                          {short(holder.coins)}
                        </span>
                      </div>
                      <Progress value={Math.round((holder.coins / biggest) * 100)} className="h-1" />
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>

      <TreasuryCard guildId={guildId} treasury={treasury} unit={unit} />
      <RulesCard guildId={guildId} initial={economy.rules} />
    </>
  );
}
