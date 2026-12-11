import { CircleUser, Eye, ShieldX, Star, TriangleAlert, Zap } from "runeicons-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { ActivityChart } from "@/components/dashboard/activity-chart";
import { Person } from "@/components/dashboard/person";
import { ActionTag } from "@/components/dashboard/action-tag";
import { StatStrip } from "@/components/dashboard/stat-strip";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { memberName, tagsOf } from "@/components/phaethon/model";
import { memberAvatarUrl } from "@/lib/discord-guilds";
import { short, timeAgo } from "@/lib/format";
import { guildIdOrNotFound } from "@/lib/guild-id";
import { getPanelAccess } from "@/lib/panel-db/access";
import { getRecentModeration } from "@/lib/panel-db/audit/audit";
import { memberLabel, toAuditLines } from "@/lib/panel-db/audit/audit-lines";
import { getActivityTrend } from "@/lib/panel-db/activity-trend/activity-trend";
import { isTrendPeriod, percentChange, type TrendPeriod } from "@/lib/panel-db/activity-trend/activity-trend-schema";
import { getModules } from "@/lib/panel-db/modules/modules";
import { getOverview } from "@/lib/panel-db/overview";
import { getPhaethonTop } from "@/lib/panel-db/phaethon/phaethon";

/** Charge le tableau de bord avec la session de l'utilisateur (la base vérifie l'accès). Lit les cookies : à rendre dans un <Suspense>. */
export async function DashboardData({
  params,
  searchParams,
}: Readonly<{ params: Promise<{ guildId: string }>; searchParams: Promise<{ range?: string | string[] }> }>) {
  const guildId = guildIdOrNotFound((await params).guildId);
  const range = Number((await searchParams).range);
  const days: TrendPeriod = isTrendPeriod(range) ? range : 7;
  const access = await getPanelAccess(guildId);

  if (access.state !== "granted") {
    return (
      <Alert variant="destructive">
        <TriangleAlert />
        <AlertTitle>{access.state === "denied" ? "Access denied" : "Data unavailable"}</AlertTitle>
        <AlertDescription>
          {access.state === "denied" ? "You do not manage this server." : "The database could not be reached. Try again in a moment."}
        </AlertDescription>
      </Alert>
    );
  }

  const loaded = await Promise.all([
    getOverview(guildId),
    getRecentModeration(guildId, 6),
    getPhaethonTop(guildId, 4),
    getModules(guildId),
    getActivityTrend(guildId, days),
  ]).then(
    ([overview, audit, phaethon, modules, trend]) => ({ overview, audit, phaethon, modules, trend }),
    () => null,
  );

  if (!loaded) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Data unavailable</AlertTitle>
        <AlertDescription>The figures could not be loaded.</AlertDescription>
      </Alert>
    );
  }

  const { overview, modules } = loaded;
  const now = new Date();
  const messages = loaded.trend.buckets.reduce((sum, bucket) => sum + bucket.messages, 0);
  const voice = loaded.trend.buckets.reduce((sum, bucket) => sum + bucket.voiceMinutes, 0);
  const lines = toAuditLines(loaded.audit);
  const VERSUS = { 1: "vs the previous 24 h", 7: "vs last week", 30: "vs the previous 30 days" } as const;
  const MODULES = [
    { id: "antiraid", label: "Anti-Raid", icon: ShieldX, on: modules.antiraid },
    { id: "phaethon", label: "Phaethon", icon: Eye, on: modules.phaethon },
    { id: "casino", label: "Casino", icon: Star, on: modules.casino },
    { id: "profiling", label: "Profiling", icon: CircleUser, on: modules.profiling },
  ] as const;

  return (
    <>
      {modules.raidActive ? (
        <Alert variant="destructive">
          <TriangleAlert />
          <AlertTitle>Raid in progress</AlertTitle>
          <AlertDescription>Anti-Raid is responding.</AlertDescription>
        </Alert>
      ) : null}

      <StatStrip
        stats={[
          { label: "Messages", value: messages, note: VERSUS[days], change: percentChange(messages, loaded.trend.previous.messages) },
          { label: "Voice minutes", value: voice, note: VERSUS[days], change: percentChange(voice, loaded.trend.previous.voiceMinutes) },
          { label: "Active members", value: overview.activeMembers24h, note: `last 24 h, of ${short(overview.members)}` },
          { label: "Coins", value: overview.coinsTotal, note: "wallets and banks" },
        ]}
      />

      <ActivityChart trend={loaded.trend} />

      <div className="grid gap-4 lg:grid-cols-3 [&>*]:min-w-0">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Recent moderation</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Action</TableHead>
                  <TableHead>Member</TableHead>
                  <TableHead>By</TableHead>
                  <TableHead className="text-right">When</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center text-muted-foreground">
                      Nothing yet.
                    </TableCell>
                  </TableRow>
                ) : (
                  lines.map((line) => (
                    <TableRow key={line.id}>
                      <TableCell>
                        <ActionTag tag={line.tag} />
                      </TableCell>
                      <TableCell className="max-w-80">
                        <div className="flex items-center gap-2">
                          {line.target ? (
                            <Person name={memberLabel(line.target)} avatarUrl={memberAvatarUrl(line.target.memberId, line.target.avatar)} />
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                          {line.detail ? <span className="truncate text-muted-foreground">{line.detail.replace(/^ · /, "")}</span> : null}
                        </div>
                      </TableCell>
                      <TableCell>
                        {line.source === "automod" ? (
                          <span className="inline-flex items-center gap-2 text-muted-foreground">
                            <span className="flex size-6 items-center justify-center rounded-full">
                              <Zap size={14} />
                            </span>
                            Automod
                          </span>
                        ) : line.actor ? (
                          <Person name={memberLabel(line.actor)} avatarUrl={memberAvatarUrl(line.actor.memberId, line.actor.avatar)}>
                            {line.source === "panel" ? <span className="text-xs text-muted-foreground">via panel</span> : null}
                          </Person>
                        ) : (
                          <span className="text-muted-foreground">{line.source === "panel" ? "Panel" : "—"}</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right text-muted-foreground">{timeAgo(line.occurredAt, now)}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Modules</CardTitle>
            <CardDescription>View only</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {MODULES.map((module) => (
              <div key={module.id} className="flex items-center justify-between gap-3">
                <label htmlFor={`module-${module.id}`} className="flex items-center gap-2.5 text-sm font-medium">
                  <span className="flex size-7 items-center justify-center rounded-md text-muted-foreground">
                    <module.icon size={16} />
                  </span>
                  {module.label}
                </label>
                <Switch id={`module-${module.id}`} checked={module.on} disabled />
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Flagged accounts</CardTitle>
            <CardDescription>{loaded.phaethon.count} watched in total</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {loaded.phaethon.top.length === 0 ? <p className="text-sm text-muted-foreground">No account is flagged.</p> : null}
            {loaded.phaethon.top.map((account) => {
              const name = memberName(account.memberId, account.name);
              const avatar = memberAvatarUrl(account.memberId, account.avatar);

              return (
                <div key={account.memberId} className="flex items-center gap-3">
                  <Avatar>
                    {avatar ? <AvatarImage src={avatar} alt="" /> : null}
                    <AvatarFallback>{name.slice(0, 2).toUpperCase()}</AvatarFallback>
                  </Avatar>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-medium">{name}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {tagsOf(account.flags).slice(0, 2).join(", ") || "Watched"}
                    </span>
                  </div>
                  <Badge variant="outline">{account.score}</Badge>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>
    </>
  );
}

export function DashboardFallback() {
  return (
    <div className="flex flex-col gap-4" aria-hidden="true">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Skeleton className="h-20 rounded-xl sm:col-span-2 xl:col-span-4" />
      </div>
      <Skeleton className="h-80 rounded-xl" />
    </div>
  );
}
