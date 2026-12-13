import { Events, Status, type Client } from "discord.js";

import type { ShardRow, ShardStatus } from "@/domain/telemetry/telemetry-store.ts";
import { logger } from "@/shared/logger.ts";

/**
 * The gateway's own connection states folded into the few the developer page shows. A shard that is still getting its
 * guilds or identifying is "connecting": from the outside it is not usable yet.
 */
export function shardStatus(status: Status): ShardStatus {
  switch (status) {
    case Status.Ready:
      return "ready";
    case Status.Reconnecting:
    case Status.Resuming:
      return "reconnecting";
    case Status.Disconnected:
      return "disconnected";
    case Status.Idle:
      return "idle";
    default:
      return "connecting";
  }
}

export type ShardReporter = Readonly<{
  /** One row per shard of this process, with the guilds and members it serves. */
  snapshot: () => readonly ShardRow[];
}>;

/**
 * Follows the shards of a client: logs their connection changes and keeps, per shard, when it last became ready and how
 * many times it dropped, which the gateway does not keep. Every shard runs in this process, so a shard's guilds are read
 * from the client's cache by `guild.shardId`.
 */
export function watchShards(client: Client, now: () => Date = () => new Date()): ShardReporter {
  const readyAt = new Map<number, Date>();
  const disconnects = new Map<number, number>();

  client.on(Events.ShardReady, (shardId) => {
    readyAt.set(shardId, now());
    logger.info("Shard ready", { shardId });
  });
  client.on(Events.ShardDisconnect, (event, shardId) => {
    disconnects.set(shardId, (disconnects.get(shardId) ?? 0) + 1);
    logger.warn("Shard disconnected", { shardId, code: event.code });
  });
  client.on(Events.ShardReconnecting, (shardId) => logger.info("Shard reconnecting", { shardId }));
  client.on(Events.ShardResume, (shardId, replayed) => {
    readyAt.set(shardId, now());
    logger.info("Shard resumed", { shardId, replayedEvents: replayed });
  });
  client.on(Events.ShardError, (error, shardId) => logger.warn("Shard error", { shardId, error: error.message }));

  return {
    snapshot: () => {
      const guilds = new Map<number, { guilds: number; members: number }>();

      for (const guild of client.guilds.cache.values()) {
        const total = guilds.get(guild.shardId) ?? { guilds: 0, members: 0 };

        guilds.set(guild.shardId, { guilds: total.guilds + 1, members: total.members + guild.memberCount });
      }

      return [...client.ws.shards.values()].map((shard) => ({
        shardId: shard.id,
        status: shardStatus(shard.status),
        pingMs: shard.ping >= 0 ? Math.round(shard.ping) : null,
        guilds: guilds.get(shard.id)?.guilds ?? 0,
        members: guilds.get(shard.id)?.members ?? 0,
        disconnects: disconnects.get(shard.id) ?? 0,
        readyAt: readyAt.get(shard.id) ?? null,
      }));
    },
  };
}
