"use client";

import { number, timeAgo } from "@/lib/format";
import type { DevShard, DevShards, ShardStatus } from "@/lib/panel-db/developer/telemetry-schema";
import { Banner, DataTable, EmptyState, KpiStrip, Section, Status, type Column } from "@/v2";

/** Discord refuses a shard that serves more guilds than this: the bot must then run more shards. */
const SHARD_GUILD_LIMIT = 2_500;

const STATUS: Record<ShardStatus, Readonly<{ tone: "ok" | "warn" | "bad"; label: string }>> = {
  ready: { tone: "ok", label: "Ready" },
  connecting: { tone: "warn", label: "Connecting" },
  reconnecting: { tone: "warn", label: "Reconnecting" },
  disconnected: { tone: "bad", label: "Disconnected" },
  idle: { tone: "warn", label: "Idle" },
};

/** Servers, latency and state of each Discord connection the bot holds; the bot writes them once a minute. */
export function ShardsView({ data, now }: Readonly<{ data: DevShards; now: number }>) {
  const { shards } = data;

  if (shards.length === 0) {
    return (
      <Section title="Shards">
        <EmptyState
          icon="grid"
          title="No shard recorded yet"
          hint="The bot writes them once a minute after it starts, from this version."
        />
      </Section>
    );
  }

  const clock = new Date(now);
  const notReady = shards.filter((shard) => shard.status !== "ready");
  const guilds = shards.reduce((total, shard) => total + shard.guilds, 0);
  const fullest = shards.reduce((best, shard) => (shard.guilds > best.guilds ? shard : best), shards[0]!);
  const pings = shards.flatMap((shard) => (shard.pingMs === null ? [] : [shard.pingMs]));
  const slowest = pings.length > 0 ? Math.max(...pings) : null;
  const slowestShard = slowest === null ? null : shards.find((shard) => shard.pingMs === slowest);

  const columns: Column<DevShard>[] = [
    { key: "shard", label: "Shard", width: "minmax(0,1fr)", role: "title", cell: (shard) => <b>Shard {shard.shardId}</b> },
    {
      key: "load",
      label: "Load",
      width: "190px",
      cell: (shard) => (
        <>
          <span className="n">{number(shard.guilds)} servers</span>
          <small>{number(shard.members)} members</small>
        </>
      ),
    },
    {
      key: "latency",
      label: "Latency",
      width: "200px",
      cell: (shard) => (
        <>
          <span className="n">{shard.pingMs === null ? "—" : `${number(shard.pingMs)} ms`}</span>
          <small>
            {number(shard.disconnects)} {shard.disconnects === 1 ? "disconnection" : "disconnections"}
          </small>
        </>
      ),
    },
    {
      key: "status",
      label: "Status",
      width: "170px",
      role: "status",
      cell: (shard) => (
        <>
          <Status tone={STATUS[shard.status].tone}>{STATUS[shard.status].label}</Status>
          <small>{shard.readyAt ? `Ready ${timeAgo(new Date(shard.readyAt), clock)}` : "Not ready yet"}</small>
        </>
      ),
    },
  ];

  return (
    <>
      {data.stale ? (
        <Banner tone="bad" title="The bot is not reporting">
          Last write {data.updatedAt ? timeAgo(new Date(data.updatedAt), clock) : "never"}: the figures below are those of its last minute
          alive.
        </Banner>
      ) : (
        notReady.length > 0 && (
          <Banner tone="bad" title={notReady.length === 1 ? "A shard is not ready" : `${notReady.length} shards are not ready`}>
            Shard {notReady.map((shard) => shard.shardId).join(", ")}: the servers it carries do not receive events until it is back.
          </Banner>
        )
      )}
      <KpiStrip
        items={[
          { label: "Shards", value: number(shards.length), context: "One process" },
          { label: "Servers", value: number(guilds), context: `${number(Math.round(guilds / shards.length))} per shard` },
          {
            label: "Fullest shard",
            value: number(fullest.guilds),
            context: `Shard ${fullest.shardId}, limit ${number(SHARD_GUILD_LIMIT)}`,
          },
          {
            label: "Slowest ping",
            value: slowest === null ? "—" : `${number(slowest)} ms`,
            context: slowestShard ? `Shard ${slowestShard.shardId}` : undefined,
          },
        ]}
      />
      <Section
        title="Shards"
        caption="Written once a minute. The bot follows Discord’s recommendation (about one shard per 1,000 servers) at each start."
      >
        <DataTable label="Shards" columns={columns} rows={shards} rowKey={(shard) => String(shard.shardId)} />
      </Section>
    </>
  );
}
