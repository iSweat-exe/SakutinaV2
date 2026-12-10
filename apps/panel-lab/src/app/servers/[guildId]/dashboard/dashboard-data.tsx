import { Activity, Coins, MessageSquare, ShieldAlert, Users } from "lucide-react";
import type { ComponentType } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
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
import { getModules } from "@/lib/panel-db/modules/modules";
import { getOverview } from "@/lib/panel-db/overview";
import { getPhaethonTop } from "@/lib/panel-db/phaethon/phaethon";

/** Charge le tableau de bord avec la session de l'utilisateur (la base vérifie l'accès). Lit les cookies : à rendre dans un <Suspense>. */
export async function DashboardData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  const guildId = guildIdOrNotFound((await params).guildId);
  const access = await getPanelAccess(guildId);

  if (access.state !== "granted") {
    return (
      <Alert variant="destructive">
        <ShieldAlert />
        <AlertTitle>{access.state === "denied" ? "Access denied" : "Data unavailable"}</AlertTitle>
        <AlertDescription>
          {access.state === "denied" ? "You do not manage this server." : "The database could not be reached. Try again in a moment."}
        </AlertDescription>
      </Alert>
    );
  }

  const loaded = await Promise.all([getOverview(guildId), getRecentModeration(guildId, 6), getPhaethonTop(guildId, 4), getModules(guildId)]).then(
    ([overview, audit, phaethon, modules]) => ({ overview, audit, phaethon, modules }),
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
  const lines = toAuditLines(loaded.audit);
  const busiest = [...overview.hourly].sort((a, b) => b.messages - a.messages).slice(0, 5);
  const peak = Math.max(1, ...busiest.map((slot) => slot.messages));
  const MODULES = [
    { id: "antiraid", label: "Anti-Raid", on: modules.antiraid },
    { id: "phaethon", label: "Phaethon", on: modules.phaethon },
    { id: "casino", label: "Casino", on: modules.casino },
    { id: "profiling", label: "Profiling", on: modules.profiling },
  ] as const;

  return (
    <>
      {modules.raidActive ? (
        <Alert variant="destructive">
          <ShieldAlert />
          <AlertTitle>Raid in progress</AlertTitle>
          <AlertDescription>Anti-Raid is responding.</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat icon={MessageSquare} title="Messages" description="Last 24 hours" value={short(overview.messages24h)} />
        <Stat icon={Activity} title="Active members" description="Last 24 hours" value={short(overview.activeMembers24h)} />
        <Stat icon={Users} title="Members" description="In the server" value={short(overview.members)} />
        <Stat icon={Coins} title="Coins" description="In circulation" value={short(overview.coinsTotal)} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Recent moderation</CardTitle>
            <CardDescription>The latest actions taken on this server.</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Action</TableHead>
                  <TableHead>Member</TableHead>
                  <TableHead className="text-right">When</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={3} className="text-center text-muted-foreground">
                      Nothing yet.
                    </TableCell>
                  </TableRow>
                ) : (
                  lines.map((line) => (
                    <TableRow key={line.id}>
                      <TableCell>
                        <Badge variant="secondary">{line.tag}</Badge>
                      </TableCell>
                      <TableCell className="max-w-64 truncate">
                        {line.target ? memberLabel(line.target) : "—"}
                        <span className="text-muted-foreground">{line.suffix}</span>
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
            <CardDescription>Read-only for now.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {MODULES.map((module) => (
              <div key={module.id} className="flex items-center justify-between gap-3">
                <label htmlFor={`module-${module.id}`} className="text-sm font-medium">
                  {module.label}
                </label>
                <Switch id={`module-${module.id}`} checked={module.on} disabled />
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Busiest hours</CardTitle>
            <CardDescription>Messages per UTC hour.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {busiest.map((slot) => (
              <div key={slot.at} className="flex flex-col gap-1.5">
                <div className="flex justify-between text-sm">
                  <span>{String(slot.hour).padStart(2, "0")}:00</span>
                  <span className="text-muted-foreground">{slot.messages.toLocaleString("en-US")}</span>
                </div>
                <Progress value={(slot.messages / peak) * 100} />
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Flagged accounts</CardTitle>
            <CardDescription>{loaded.phaethon.count} watched by Phaethon.</CardDescription>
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
                    <span className="truncate text-xs text-muted-foreground">{tagsOf(account.flags).slice(0, 2).join(", ") || "Watched"}</span>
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

function Stat({ icon: Icon, title, description, value }: Readonly<{ icon: ComponentType<{ className?: string }>; title: string; description: string; value: string }>) {
  return (
    <Card className="gap-2">
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-sm font-medium">{title}</CardTitle>
        <Icon className="size-4 text-muted-foreground" />
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold">{value}</div>
        <p className="text-xs text-muted-foreground">{description}</p>
      </CardContent>
    </Card>
  );
}

export function DashboardFallback() {
  return (
    <div className="flex flex-col gap-4" aria-hidden="true">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-28 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-80 rounded-xl" />
    </div>
  );
}
