import { describe, expect, test } from "bun:test";

import { StaffAlerts, type StaffAlert } from "@/domain/telemetry/staff-alerts.ts";
import type { ShardRow } from "@/domain/telemetry/telemetry-store.ts";

const MB = 1_048_576;
const shard = (shardId: number, status: ShardRow["status"]): ShardRow => ({
  shardId,
  status,
  pingMs: null,
  guilds: 1,
  members: 1,
  disconnects: 0,
  readyAt: null,
});

function setup() {
  let now = new Date("2026-12-13T10:00:00Z");
  const sent: StaffAlert[] = [];
  const alerts = new StaffAlerts(() => now);

  alerts.attach(async (alert) => void sent.push(alert));

  return { alerts, sent, advance: (ms: number) => void (now = new Date(now.getTime() + ms)) };
}

describe("StaffAlerts", () => {
  test("warns once a day when the database nears 500 MB", () => {
    const { alerts, sent, advance } = setup();

    alerts.databaseSize(300 * MB);
    expect(sent).toHaveLength(0);

    alerts.databaseSize(460 * MB);
    alerts.databaseSize(470 * MB);
    expect(sent).toEqual([{ kind: "database", usedMb: 460, limitMb: 500 }]);

    advance(25 * 60 * 60_000);
    alerts.databaseSize(480 * MB);
    expect(sent).toHaveLength(2);
  });

  test("announces a repeated error once, then counts the repeats", () => {
    const { alerts, sent, advance } = setup();

    alerts.error("command", "casino slots", "boom", null);
    alerts.error("command", "casino slots", "boom", null);
    alerts.error("command", "casino slots", "boom", null);
    expect(sent).toHaveLength(1);

    advance(31 * 60_000);
    alerts.error("command", "casino slots", "boom", null);
    expect(sent[1]).toMatchObject({ kind: "error", grouped: 2 });
  });

  test("caps a burst of different errors", () => {
    const { alerts, sent } = setup();

    for (let index = 0; index < 20; index += 1) alerts.error("event", "x", `failure ${index}`, null);

    expect(sent).toHaveLength(5);
  });

  test("sends nothing before a notifier is attached", () => {
    expect(() => new StaffAlerts().error("job", "x", "boom", null)).not.toThrow();
  });

  describe("shards", () => {
    test("a shard that stays down for three minutes is announced, once an hour", () => {
      const { alerts, sent, advance } = setup();

      alerts.shards([shard(0, "ready"), shard(1, "reconnecting")]);
      advance(2 * 60_000);
      alerts.shards([shard(0, "ready"), shard(1, "reconnecting")]);
      expect(sent).toHaveLength(0);

      advance(60_000);
      alerts.shards([shard(0, "ready"), shard(1, "reconnecting")]);
      expect(sent).toEqual([{ kind: "shard", shardId: 1, status: "reconnecting", minutes: 3 }]);

      advance(30 * 60_000);
      alerts.shards([shard(0, "ready"), shard(1, "disconnected")]);
      expect(sent).toHaveLength(1);

      advance(31 * 60_000);
      alerts.shards([shard(0, "ready"), shard(1, "disconnected")]);
      expect(sent).toHaveLength(2);
    });

    test("a shard back to ready starts again from zero, and a removed shard is forgotten", () => {
      const { alerts, sent, advance } = setup();

      alerts.shards([shard(0, "connecting")]);
      advance(2 * 60_000);
      alerts.shards([shard(0, "ready")]);
      advance(2 * 60_000);
      alerts.shards([shard(0, "connecting")]);
      advance(2 * 60_000);
      alerts.shards([shard(0, "connecting")]);
      expect(sent).toHaveLength(0);

      alerts.shards([shard(1, "ready")]);
      advance(5 * 60_000);
      alerts.shards([shard(0, "connecting")]);
      expect(sent).toHaveLength(0);
    });
  });
});
