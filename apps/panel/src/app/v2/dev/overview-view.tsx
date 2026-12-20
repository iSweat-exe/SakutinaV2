import Link from "next/link";
import { formatUptime, number } from "@/lib/format";
import { guildIconUrl } from "@/lib/discord-guilds";
import type { BotHealth } from "@/lib/bot-health";
import type { DevOverview } from "@/lib/panel-db/developer/developer-schema";
import type { DevJob, DevShards, DevUptime } from "@/lib/panel-db/developer/telemetry-schema";
import type { RenderInfo } from "@/lib/render/render";
import { deployState, regionLabel } from "@/lib/render/render-schema";
import { Banner, Icon, KpiStrip, Section, Status, type IconName } from "@/v2";
import { megabytes, utc } from "@/v2/dev-format";

const DB_LIMIT_BYTES = 524_288_000;
const shortCommit = (id: string | null) => (id ? id.slice(0, 7) : null);
const DEPLOY_TONE = { live: "ok", deploying: "warn", failed: "bad", other: "idle" } as const;

interface Concern {
  label: string;
  href: string;
  tone: "warn" | "bad";
}

/** What needs a look right now, from the figures the overview already carries; each links to the page that explains it. */
function concernsOf(overview: DevOverview, now: number): Concern[] {
  const concerns: Concern[] = [];
  const silentMinutes = overview.lastHeartbeatAt ? (now - new Date(overview.lastHeartbeatAt).getTime()) / 60_000 : null;

  if (silentMinutes !== null && silentMinutes > 3) {
    concerns.push({ label: "No heartbeat for more than 3 minutes", href: "/v2/dev/uptime", tone: "bad" });
  }
  if (overview.errors24h > 0) {
    concerns.push({ label: `${number(overview.errors24h)} errors in the last 24 hours`, href: "/v2/dev/errors", tone: "warn" });
  }
  if (overview.jobsLate > 0) {
    concerns.push({ label: `${number(overview.jobsLate)} background jobs not running`, href: "/v2/dev/jobs", tone: "bad" });
  }
  if (overview.dbBytes !== null && overview.dbBytes > 0.8 * DB_LIMIT_BYTES) {
    concerns.push({ label: `Database at ${megabytes(overview.dbBytes)} of 500 MB`, href: "/v2/dev/database", tone: "bad" });
  }
  return concerns;
}

export function OverviewView({
  overview,
  health,
  pingMs,
  render,
  jobs,
  uptime,
  shards,
  now,
}: Readonly<{
  overview: DevOverview;
  health: BotHealth;
  pingMs: number | null;
  render: RenderInfo;
  jobs: ReadonlyArray<DevJob> | null;
  uptime: DevUptime | null;
  shards: DevShards | null;
  now: number;
}>) {
  const concerns = concernsOf(overview, now);
  const silentMinutes = overview.lastHeartbeatAt ? Math.round((now - new Date(overview.lastHeartbeatAt).getTime()) / 60_000) : null;
  const shardPings = (shards?.shards ?? []).flatMap((shard) => (shard.pingMs === null ? [] : [shard.pingMs]));
  const shardPing = shardPings.length > 0 ? Math.max(...shardPings) : null;
  const checks: ReadonlyArray<Readonly<{ icon: IconName; label: string; value: string; note: string; href: string }>> = [
    {
      icon: "alert",
      label: "Errors",
      value: number(overview.errors24h),
      note: "In the last 24 hours",
      href: "/v2/dev/errors",
    },
    {
      icon: "clock",
      label: "Background jobs",
      value: jobs ? `${number(jobs.length - overview.jobsLate)} / ${number(jobs.length)}` : "—",
      note: overview.jobsLate === 0 ? "All healthy" : `${number(overview.jobsLate)} not running`,
      href: "/v2/dev/jobs",
    },
    {
      icon: "pulse",
      label: "Availability",
      value: uptime?.uptime30d == null ? "—" : `${uptime.uptime30d}%`,
      note: silentMinutes !== null && silentMinutes > 3 ? "No heartbeat now" : "Last 30 days",
      href: "/v2/dev/uptime",
    },
    {
      icon: "grid",
      label: "Shards",
      value: shards ? `${number(shards.shards.filter((shard) => shard.status === "ready").length)} ready` : "—",
      note: shardPing === null ? "No ping yet" : `Ping ${number(shardPing)} ms`,
      href: "/v2/dev/shards",
    },
  ];

  return (
    <>
      {concerns.length === 0 ? (
        <Banner title="Nothing needs your attention">No recent errors, every background job ran on time, and the database has room.</Banner>
      ) : (
        <Banner tone={concerns.some((c) => c.tone === "bad") ? "bad" : "warn"} title="Needs attention">
          {concerns.map((c, i) => (
            <span key={c.href}>
              {i > 0 && " · "}
              <Link href={c.href} className="dv-link">
                {c.label}
              </Link>
            </span>
          ))}
        </Banner>
      )}
      <KpiStrip
        items={[
          {
            label: "Servers",
            value: number(overview.guilds),
            context: overview.guildsJoined7d > 0 ? `+${number(overview.guildsJoined7d)} this week` : "Where the bot lives",
          },
          { label: "Unique users", value: number(overview.uniqueUsers), context: "Across all servers" },
          {
            label: "Members",
            value: number(overview.members),
            context: overview.humans > 0 ? `${number(overview.humans)} humans, counted per server` : "Counted per server",
          },
          { label: "Developers", value: number(overview.developers), context: "With panel access" },
        ]}
      />
      <Section title="Health" caption="Four checks, one glance each.">
        <div className="dv-hl">
          {checks.map((check) => (
            <Link className="dv-hc" key={check.href} href={check.href}>
              <span className="hi">
                <Icon name={check.icon} />
              </span>
              <span className="whn">{check.label}</span>
              <b className="hv">{check.value}</b>
              <span className="hs">{check.note}</span>
            </Link>
          ))}
        </div>
      </Section>
      <div className="cols2">
        <section className="col colA" aria-label="Bot">
          <div className="sh">
            <div>
              <h2 className="t">Bot</h2>
              <p>Live state from its health endpoint.</p>
            </div>
            {health.state !== "unreachable" && (
              <span className="mono">
                {health.version ? `v${health.version}` : "—"}
                {shortCommit(health.commit) ? ` · ${shortCommit(health.commit)}` : ""}
              </span>
            )}
          </div>
          <dl className="dv-kv">
            <Row label="State">
              <Status tone={health.state === "operational" ? "ok" : health.state === "degraded" ? "warn" : "bad"}>
                {health.state === "operational" ? "Online" : health.state === "degraded" ? "Degraded" : "Unreachable"}
              </Status>
            </Row>
            {health.state !== "unreachable" && (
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
            <Row label="Team synced">{utc(overview.developersSyncedAt)}</Row>
          </dl>
        </section>
        <section className="col colB" aria-label="Servers and hosting">
          <div className="sh">
            <div>
              <h2 className="t">Newest servers</h2>
              <p>Where the bot joined most recently.</p>
            </div>
          </div>
          <div className="dv-news">
            {overview.recentGuilds.length === 0 && <p className="dv-none">No server yet.</p>}
            {overview.recentGuilds.map((guild) => {
              const name = guild.name ?? `Server ${guild.id}`;
              const icon = guildIconUrl({ id: guild.id, icon: guild.icon });
              return (
                <div className="dv-new" key={guild.id}>
                  <span className="av">
                    {/* eslint-disable-next-line @next/next/no-img-element -- a Discord CDN picture of unknown size */}
                    {icon ? <img src={icon} alt="" /> : name.slice(0, 2).toUpperCase()}
                  </span>
                  <span className="grow">
                    <b>{name}</b>
                    <small>{guild.memberCount === null ? "—" : `${number(guild.memberCount)} members`}</small>
                  </span>
                  <span className="mono">{guild.joinedAt ? utc(guild.joinedAt).slice(0, 10) : ""}</span>
                </div>
              );
            })}
          </div>
          <div className="sh" style={{ marginTop: 8 }}>
            <div>
              <h2 className="t">Hosting</h2>
              <p>The service the bot runs on.</p>
            </div>
          </div>
          <Hosting render={render} />
        </section>
      </div>
    </>
  );
}

function Row({ label, children }: Readonly<{ label: string; children: React.ReactNode }>) {
  return (
    <div className="kr">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Hosting({ render }: Readonly<{ render: RenderInfo }>) {
  if (render.state === "unconfigured") {
    return (
      <div className="dv-hosting">
        <Icon name="info" />
        <p>
          Not connected. Set <code>RENDER_API_KEY</code> and <code>RENDER_SERVICE_ID</code> on the panel to see the region, plan and
          deploys.
        </p>
      </div>
    );
  }

  if (render.state === "error") {
    return <Status tone="bad">{render.reason}</Status>;
  }

  const { service, deploys } = render;
  const latest = deploys[0];

  return (
    <>
      <dl className="dv-kv">
        <Row label="Service">
          {service.name}
          {service.type ? ` · ${service.type.replaceAll("_", " ")}` : ""}
        </Row>
        <Row label="Status">
          {service.suspended ? (
            <Status tone="bad">Suspended</Status>
          ) : latest ? (
            <Status tone={DEPLOY_TONE[deployState(latest.status)]}>{latest.status.replaceAll("_", " ")}</Status>
          ) : (
            "—"
          )}
        </Row>
        <Row label="Location">{service.region ? regionLabel(service.region) : "—"}</Row>
        <Row label="Plan">{service.plan ?? "—"}</Row>
        {service.dashboardUrl && (
          <Row label="Dashboard">
            <a className="dv-link" href={service.dashboardUrl} target="_blank" rel="noopener noreferrer">
              Open on Render
            </a>
          </Row>
        )}
      </dl>
      {deploys.length > 0 && (
        <div className="dv-deploys">
          <h3>Recent deploys</h3>
          {deploys.map((deploy, index) => (
            <div className="dv-deploy" key={`${deploy.createdAt ?? index}`}>
              <Status tone={DEPLOY_TONE[deployState(deploy.status)]}>{deploy.status.replaceAll("_", " ")}</Status>
              <span className="msg">
                {shortCommit(deploy.commitId) ? `${shortCommit(deploy.commitId)} · ` : ""}
                {deploy.commitMessage?.split("\n")[0] ?? "—"}
              </span>
              <span className="mono">{utc(deploy.createdAt)}</span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
