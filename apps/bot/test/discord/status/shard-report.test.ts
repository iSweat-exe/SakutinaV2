import { EventEmitter } from "node:events";

import { Events, Status, type Client } from "discord.js";
import { expect, test } from "bun:test";

import { shardStatus, watchShards } from "@/discord/status/shard-report.ts";

const NOW = new Date("2026-12-13T10:00:00Z");

/** The few parts of a client the report reads: a guild cache, the shards of the gateway and the event emitter. */
function fakeClient(shards: Array<{ id: number; status: Status; ping: number }>, guilds: Array<{ shardId: number; memberCount: number }>) {
  const client = Object.assign(new EventEmitter(), {
    guilds: { cache: new Map(guilds.map((guild, index) => [String(index), guild])) },
    ws: { shards: new Map(shards.map((shard) => [shard.id, shard])) },
  });

  return client;
}

test("l'état de la passerelle est ramené à cinq états lisibles", () => {
  expect(shardStatus(Status.Ready)).toBe("ready");
  expect(shardStatus(Status.Resuming)).toBe("reconnecting");
  expect(shardStatus(Status.Reconnecting)).toBe("reconnecting");
  expect(shardStatus(Status.Disconnected)).toBe("disconnected");
  expect(shardStatus(Status.Idle)).toBe("idle");
  expect(shardStatus(Status.Identifying)).toBe("connecting");
  expect(shardStatus(Status.WaitingForGuilds)).toBe("connecting");
});

test("chaque shard compte ses serveurs et ses membres, son ping inconnu est absent", () => {
  const client = fakeClient(
    [
      { id: 0, status: Status.Ready, ping: 41.6 },
      { id: 1, status: Status.Connecting, ping: -1 },
    ],
    [
      { shardId: 0, memberCount: 100 },
      { shardId: 0, memberCount: 250 },
      { shardId: 1, memberCount: 7 },
    ],
  );
  const report = watchShards(client as unknown as Client, () => NOW);

  expect(report.snapshot()).toEqual([
    { shardId: 0, status: "ready", pingMs: 42, guilds: 2, members: 350, disconnects: 0, readyAt: null },
    { shardId: 1, status: "connecting", pingMs: null, guilds: 1, members: 7, disconnects: 0, readyAt: null },
  ]);
});

test("les déconnexions sont comptées par shard, et le moment où il redevient prêt est retenu", () => {
  const client = fakeClient(
    [
      { id: 0, status: Status.Ready, ping: 30 },
      { id: 1, status: Status.Ready, ping: 35 },
    ],
    [],
  );
  const report = watchShards(client as unknown as Client, () => NOW);

  client.emit(Events.ShardDisconnect, { code: 1006 }, 1);
  client.emit(Events.ShardDisconnect, { code: 1006 }, 1);
  client.emit(Events.ShardReady, 0);
  client.emit(Events.ShardResume, 1, 12);

  const [first, second] = report.snapshot();

  expect(first).toMatchObject({ shardId: 0, disconnects: 0, readyAt: NOW });
  expect(second).toMatchObject({ shardId: 1, disconnects: 2, readyAt: NOW });
});
