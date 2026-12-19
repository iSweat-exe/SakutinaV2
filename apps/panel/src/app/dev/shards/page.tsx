import type { Metadata } from "next";
import { Activity, Layers2, Server } from "runeicons-react";
import { DataUnavailable, DevPage } from "@/components/dev/dev-page";
import { Empty } from "@/components/kit/empty";
import { Section } from "@/components/kit/section";
import { StatTiles } from "@/components/kit/stat-tiles";
import { Status } from "@/components/kit/status";
import type { Tint } from "@/components/kit/tint";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { number, timeAgo } from "@/lib/format";
import { getDevShards } from "@/lib/panel-db/developer/developer";
import type { ShardStatus } from "@/lib/panel-db/developer/telemetry-schema";

export const metadata: Metadata = { title: "Shards · Developer" };

/** Discord refuses a shard that serves more guilds than this: the bot must then run more shards. */
const SHARD_GUILD_LIMIT = 2_500;
/** From here, the page warns: a shard fills up between two deployments. */
const SHARD_GUILD_WARNING = 2_000;

const STATUS: Record<ShardStatus, Readonly<{ tint: Tint; label: string }>> = {
  ready: { tint: "green", label: "Ready" },
  connecting: { tint: "amber", label: "Connecting" },
  reconnecting: { tint: "amber", label: "Reconnecting" },
  disconnected: { tint: "rose", label: "Disconnected" },
  idle: { tint: "amber", label: "Idle" },
};

async function ShardsData() {
  const data = await getDevShards().catch(() => null);

  if (!data) {
    return <DataUnavailable />;
  }

  if (data.shards.length === 0) {
    return (
      <Section title="Shards">
        <Empty icon={Layers2} title="No shard recorded yet" hint="The bot writes them once a minute after it starts, from this version." />
      </Section>
    );
  }

  const now = new Date();
  const { shards } = data;
  const notReady = shards.filter((shard) => shard.status !== "ready");
  const guilds = shards.reduce((total, shard) => total + shard.guilds, 0);
  const fullest = shards.reduce((best, shard) => (shard.guilds > best.guilds ? shard : best), shards[0]!);
  const pings = shards.flatMap((shard) => (shard.pingMs === null ? [] : [shard.pingMs]));
  const slowest = pings.length > 0 ? Math.max(...pings) : null;
  const fullestTint: Tint = fullest.guilds >= SHARD_GUILD_LIMIT ? "rose" : fullest.guilds >= SHARD_GUILD_WARNING ? "amber" : "green";

  return (
    <div className="flex flex-col gap-4">
      {data.stale ? (
        <Alert variant="destructive">
          <AlertTitle>The bot is not reporting</AlertTitle>
          <AlertDescription>
            Last write {data.updatedAt ? timeAgo(new Date(data.updatedAt), now) : "never"}: the figures below are those of its last minute
            alive.
          </AlertDescription>
        </Alert>
      ) : notReady.length > 0 ? (
        <Alert variant="destructive">
          <AlertTitle>{notReady.length === 1 ? "A shard is not ready" : `${notReady.length} shards are not ready`}</AlertTitle>
          <AlertDescription>
            Shard {notReady.map((shard) => shard.shardId).join(", ")}: the servers it carries do not receive events until it is back.
          </AlertDescription>
        </Alert>
      ) : null}
      <StatTiles
        tiles={[
          { icon: Layers2, tint: "violet", label: "Shards", value: number(shards.length), note: "One process" },
          {
            icon: Server,
            tint: "blue",
            label: "Servers",
            value: number(guilds),
            note: `${number(Math.round(guilds / shards.length))} per shard`,
          },
          {
            icon: Server,
            tint: fullestTint,
            label: "Fullest shard",
            value: number(fullest.guilds),
            note: `Shard ${fullest.shardId}, limit ${number(SHARD_GUILD_LIMIT)}`,
          },
          { icon: Activity, tint: "green", label: "Slowest ping", value: slowest === null ? "—" : `${number(slowest)} ms` },
        ]}
      />
      <Section
        title="Shards"
        hint="Written once a minute. The bot follows Discord's recommendation (about one shard per 1,000 servers) at each start."
        flush
      >
        <ul className="divide-y">
          {shards.map((shard) => {
            const state = STATUS[shard.status];

            return (
              <li
                key={shard.shardId}
                className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 px-4 py-3 text-sm lg:grid-cols-[6rem_1fr_8rem_8rem_auto]"
              >
                <span className="font-medium tabular-nums">Shard {shard.shardId}</span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {number(shard.guilds)} servers
                  <br />
                  {number(shard.members)} members
                </span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {shard.pingMs === null ? "—" : `${number(shard.pingMs)} ms`}
                  <br />
                  {number(shard.disconnects)} {shard.disconnects === 1 ? "disconnection" : "disconnections"}
                </span>
                <span className="text-xs text-muted-foreground">
                  {shard.readyAt ? `Ready ${timeAgo(new Date(shard.readyAt), now)}` : "Not ready yet"}
                </span>
                <span className="justify-self-end">
                  <Status tint={state.tint} dot>
                    {state.label}
                  </Status>
                </span>
              </li>
            );
          })}
        </ul>
      </Section>
    </div>
  );
}

export default function ShardsPage() {
  return (
    <DevPage title="Shards">
      <ShardsData />
    </DevPage>
  );
}
