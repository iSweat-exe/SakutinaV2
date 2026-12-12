import { Layers2, Server, Tag, TriangleAlert, Users } from "runeicons-react";
import { Empty } from "@/components/kit/empty";
import { Status } from "@/components/kit/status";
import { Section } from "@/components/kit/section";
import { StatTiles } from "@/components/kit/stat-tiles";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { getBotHealth, type BotHealth } from "@/lib/bot-health";
import { formatUptime, number } from "@/lib/format";
import { guildIconUrl } from "@/lib/discord-guilds";
import { getDevOverview } from "@/lib/panel-db/developer/developer";
import type { DevOverview } from "@/lib/panel-db/developer/developer-schema";

/** Loads the overview on the server and hands it to the view as parameters. Reads cookies: render it inside a <Suspense>. */
export async function DevOverviewData() {
  const [overview, health] = await Promise.all([getDevOverview().catch(() => null), getBotHealth()]);

  if (overview === null) {
    return (
      <Alert variant="destructive">
        <TriangleAlert />
        <AlertTitle>Data unavailable</AlertTitle>
        <AlertDescription>The overview could not be loaded.</AlertDescription>
      </Alert>
    );
  }

  return <DevOverviewView overview={overview} health={health} />;
}

function DevOverviewView({ overview, health }: Readonly<{ overview: DevOverview; health: BotHealth }>) {
  return (
    <div className="flex flex-col gap-4">
      <StatTiles
        tiles={[
          { icon: Server, tint: "blue", label: "Servers", value: number(overview.guilds) },
          {
            icon: Users,
            tint: "teal",
            label: "Members",
            value: number(overview.members),
            note: overview.humans > 0 ? `${number(overview.humans)} human` : undefined,
          },
          { icon: Layers2, tint: "violet", label: "Developers", value: number(overview.developers) },
          { icon: Tag, tint: "amber", label: "Latest release", value: overview.latestVersion ?? "—" },
        ]}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Bot" hint="Live state from its health endpoint">
          <HealthRows health={health} syncedAt={overview.developersSyncedAt} />
        </Section>
        <Section title="Newest servers" hint="Where the bot joined most recently" flush>
          {overview.recentGuilds.length === 0 ? (
            <Empty icon={Server} title="No server yet" />
          ) : (
            <ul className="divide-y">
              {overview.recentGuilds.map((guild) => {
                const name = guild.name ?? `Server ${guild.id}`;
                const icon = guildIconUrl({ id: guild.id, icon: guild.icon });

                return (
                  <li key={guild.id} className="flex items-center gap-3 px-4 py-2.5">
                    <Avatar className="size-8">
                      {icon ? <AvatarImage src={icon} alt="" /> : null}
                      <AvatarFallback>{name.slice(0, 2).toUpperCase()}</AvatarFallback>
                    </Avatar>
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{name}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {guild.memberCount === null ? "—" : `${number(guild.memberCount)} members`}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>
      </div>
    </div>
  );
}

function HealthRows({ health, syncedAt }: Readonly<{ health: BotHealth; syncedAt: string | null }>) {
  const state = health.state === "operational" ? "green" : health.state === "degraded" ? "amber" : "rose";
  const label = health.state === "operational" ? "Online" : health.state === "degraded" ? "Degraded" : "Unreachable";

  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
      <dt className="text-muted-foreground">State</dt>
      <dd>
        <Status tint={state} dot>
          {label}
        </Status>
      </dd>
      {health.state === "unreachable" ? null : (
        <>
          <dt className="text-muted-foreground">Uptime</dt>
          <dd>{formatUptime(health.uptimeSeconds)}</dd>
          <dt className="text-muted-foreground">Discord</dt>
          <dd>{health.discordConnected ? `Connected${health.pingMs === null ? "" : ` · ${health.pingMs} ms`}` : "Disconnected"}</dd>
          <dt className="text-muted-foreground">Memory</dt>
          <dd>{health.memoryMb} MB</dd>
        </>
      )}
      <dt className="text-muted-foreground">Team synced</dt>
      <dd>{syncedAt ? new Date(syncedAt).toUTCString() : "Never"}</dd>
    </dl>
  );
}
