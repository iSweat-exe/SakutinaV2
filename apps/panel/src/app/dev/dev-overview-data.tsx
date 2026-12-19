import Link from "next/link";
import { Code, Layers2, Server, TriangleAlert, Users } from "runeicons-react";
import { Empty } from "@/components/kit/empty";
import { Status } from "@/components/kit/status";
import type { Tint } from "@/components/kit/tint";
import { Section } from "@/components/kit/section";
import { StatTiles } from "@/components/kit/stat-tiles";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { getBotHealth, type BotHealth } from "@/lib/bot-health";
import { measureBotPing } from "@/lib/bot-ping";
import { formatUptime, number } from "@/lib/format";
import { guildIconUrl } from "@/lib/discord-guilds";
import { getDevOverview } from "@/lib/panel-db/developer/developer";
import type { DevOverview } from "@/lib/panel-db/developer/developer-schema";
import { megabytes } from "@/components/dev/dev-page";
import { getRenderInfo, type RenderInfo } from "@/lib/render/render";
import { deployState, regionLabel, type RenderDeploy } from "@/lib/render/render-schema";

/** Loads the overview on the server and hands it to the view as parameters. Reads cookies: render it inside a <Suspense>. */
export async function DevOverviewData() {
  const [overview, health, pingMs, render] = await Promise.all([
    getDevOverview().catch(() => null),
    getBotHealth(),
    measureBotPing(),
    getRenderInfo(),
  ]);

  if (overview === null) {
    return (
      <Alert variant="destructive">
        <TriangleAlert />
        <AlertTitle>Data unavailable</AlertTitle>
        <AlertDescription>The overview could not be loaded.</AlertDescription>
      </Alert>
    );
  }

  return <DevOverviewView overview={overview} health={health} pingMs={pingMs} render={render} now={new Date().getTime()} />;
}

function DevOverviewView({
  overview,
  health,
  pingMs,
  render,
  now,
}: Readonly<{ overview: DevOverview; health: BotHealth; pingMs: number | null; render: RenderInfo; now: number }>) {
  return (
    <div className="flex flex-col gap-4">
      <Attention overview={overview} now={now} />
      <StatTiles
        tiles={[
          {
            icon: Server,
            tint: "blue",
            label: "Servers",
            value: number(overview.guilds),
            note: overview.guildsJoined7d > 0 ? `+${number(overview.guildsJoined7d)} this week` : undefined,
          },
          { icon: Users, tint: "teal", label: "Unique users", value: number(overview.uniqueUsers), note: "across all servers" },
          {
            icon: Layers2,
            tint: "violet",
            label: "Members",
            value: number(overview.members),
            note: overview.humans > 0 ? `${number(overview.humans)} human, counted per server` : "counted per server",
          },
          { icon: Code, tint: "amber", label: "Developers", value: number(overview.developers) },
        ]}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Bot" hint="Live state from its health endpoint">
          <BotRows health={health} pingMs={pingMs} syncedAt={overview.developersSyncedAt} />
        </Section>
        <Section title="Render" hint="The service the bot runs on">
          <RenderRows render={render} />
        </Section>
      </div>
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
  );
}

/** "2026-12-12 10:03 UTC", or "—". */
const utc = (value: string | null) => {
  const date = value ? new Date(value) : null;

  return date && !Number.isNaN(date.getTime()) ? `${date.toISOString().slice(0, 16).replace("T", " ")} UTC` : "—";
};

const shortCommit = (id: string | null) => (id ? id.slice(0, 7) : null);

function Rows({ children }: Readonly<{ children: React.ReactNode }>) {
  return <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">{children}</dl>;
}

function Row({ label, children }: Readonly<{ label: string; children: React.ReactNode }>) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </>
  );
}

function BotRows({ health, pingMs, syncedAt }: Readonly<{ health: BotHealth; pingMs: number | null; syncedAt: string | null }>) {
  const tint: Tint = health.state === "operational" ? "green" : health.state === "degraded" ? "amber" : "rose";
  const label = health.state === "operational" ? "Online" : health.state === "degraded" ? "Degraded" : "Unreachable";

  return (
    <Rows>
      <Row label="State">
        <Status tint={tint} dot className="text-sm">
          {label}
        </Status>
      </Row>
      {health.state === "unreachable" ? null : (
        <>
          <Row label="Running">
            {health.version ? `v${health.version}` : "—"}
            {shortCommit(health.commit) ? ` · ${shortCommit(health.commit)}` : ""}
          </Row>
          <Row label="Uptime">{formatUptime(health.uptimeSeconds)}</Row>
          <Row label="Discord">
            {health.discordConnected ? `Connected${health.pingMs === null ? "" : ` · ${health.pingMs} ms`}` : "Disconnected"}
          </Row>
          <Row label="Commands">{health.commandP95Ms === null ? "—" : `${health.commandP95Ms} ms (95th percentile)`}</Row>
          <Row label="Memory">{health.memoryMb} MB</Row>
        </>
      )}
      <Row label="Panel → bot">{pingMs === null ? "No answer" : `${pingMs} ms`}</Row>
      <Row label="Team synced">{utc(syncedAt)}</Row>
    </Rows>
  );
}

const DEPLOY_TINT: Readonly<Record<ReturnType<typeof deployState>, Tint>> = {
  live: "green",
  deploying: "amber",
  failed: "rose",
  other: "neutral",
};

function RenderRows({ render }: Readonly<{ render: RenderInfo }>) {
  if (render.state === "unconfigured") {
    return (
      <p className="text-sm text-muted-foreground">
        Not connected. Set <code className="font-mono text-xs">RENDER_API_KEY</code> and{" "}
        <code className="font-mono text-xs">RENDER_SERVICE_ID</code> on the panel to see the region, plan and deploys here.
      </p>
    );
  }

  if (render.state === "error") {
    return (
      <Status tint="rose" dot className="text-sm">
        {render.reason}
      </Status>
    );
  }

  const { service, deploys } = render;
  const latest = deploys[0];
  const state = service.suspended ? null : latest ? deployState(latest.status) : "other";

  return (
    <div className="flex flex-col gap-4">
      <Rows>
        <Row label="Service">
          {service.name}
          {service.type ? ` · ${service.type.replaceAll("_", " ")}` : ""}
        </Row>
        <Row label="Status">
          {service.suspended ? (
            <Status tint="rose" dot className="text-sm">
              Suspended
            </Status>
          ) : latest ? (
            <Status tint={DEPLOY_TINT[state ?? "other"]} dot className="text-sm">
              {latest.status.replaceAll("_", " ")}
            </Status>
          ) : (
            "—"
          )}
        </Row>
        <Row label="Location">{service.region ? regionLabel(service.region) : "—"}</Row>
        <Row label="Plan">{service.plan ?? "—"}</Row>
        <Row label="Address">
          {service.url ? (
            <a href={service.url} target="_blank" rel="noopener noreferrer" className="inline-block py-1.5 underline underline-offset-2">
              {service.url.replace(/^https?:\/\//, "")}
            </a>
          ) : (
            "—"
          )}
        </Row>
        {service.dashboardUrl ? (
          <Row label="Dashboard">
            <a href={service.dashboardUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
              Open on Render
            </a>
          </Row>
        ) : null}
      </Rows>
      {deploys.length > 0 ? <DeployList deploys={deploys} /> : null}
    </div>
  );
}

function DeployList({ deploys }: Readonly<{ deploys: ReadonlyArray<RenderDeploy> }>) {
  return (
    <div className="flex flex-col gap-1.5 border-t pt-3">
      <h3 className="text-xs font-medium text-muted-foreground">Recent deploys</h3>
      <ul className="flex flex-col gap-1.5">
        {deploys.map((deploy, index) => (
          <li key={`${deploy.createdAt ?? index}`} className="flex items-baseline gap-2 text-xs">
            <Status tint={DEPLOY_TINT[deployState(deploy.status)]} dot className="shrink-0">
              {deploy.status.replaceAll("_", " ")}
            </Status>
            <span className="min-w-0 flex-1 truncate text-muted-foreground">
              {shortCommit(deploy.commitId) ? `${shortCommit(deploy.commitId)} · ` : ""}
              {deploy.commitMessage?.split("\n")[0] ?? "—"}
            </span>
            <span className="shrink-0 text-muted-foreground tabular-nums">{utc(deploy.createdAt)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

type Concern = Readonly<{ label: string; href: string; tint: Tint }>;

/** What needs a look right now, from the figures the overview already carries; links to the page that explains it. */
function Attention({ overview, now }: Readonly<{ overview: DevOverview; now: number }>) {
  const concerns: Concern[] = [];
  const silentMinutes = overview.lastHeartbeatAt ? (now - new Date(overview.lastHeartbeatAt).getTime()) / 60_000 : null;

  if (overview.lastHeartbeatAt !== null && silentMinutes !== null && silentMinutes > 3) {
    concerns.push({ label: "No heartbeat for more than 3 minutes", href: "/dev/uptime", tint: "rose" });
  }
  if (overview.errors24h > 0) {
    concerns.push({ label: `${number(overview.errors24h)} errors in the last 24 hours`, href: "/dev/errors", tint: "amber" });
  }
  if (overview.jobsLate > 0) {
    concerns.push({ label: `${number(overview.jobsLate)} background jobs not running`, href: "/dev/jobs", tint: "rose" });
  }
  if (overview.dbBytes !== null && overview.dbBytes > 0.8 * 524_288_000) {
    concerns.push({ label: `Database at ${megabytes(overview.dbBytes)} of 500 MB`, href: "/dev/database", tint: "rose" });
  }

  return (
    <Section title="Needs attention" hint={concerns.length === 0 ? "Nothing right now" : "Open the page to see why"}>
      {concerns.length === 0 ? (
        <Status tint="green" dot className="text-sm">
          All clear: no recent error, every job on time, the database has room.
        </Status>
      ) : (
        <ul className="flex flex-col gap-2 text-sm">
          {concerns.map((concern) => (
            <li key={concern.href}>
              <Status tint={concern.tint} dot className="text-sm">
                <Link href={concern.href} className="inline-block py-1.5 underline underline-offset-2">
                  {concern.label}
                </Link>
              </Status>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
