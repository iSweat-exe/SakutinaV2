import { expect, test } from "bun:test";
import {
  parseDevCommands,
  parseDevDatabase,
  parseDevErrors,
  parseDevGuilds,
  parseDevJobs,
  parseDevShards,
  parseDevUptime,
  projectSaturation,
} from "./telemetry-schema";

test("parseDevErrors lit les groupes et refuse une source inconnue", () => {
  const ok = {
    total_24h: 3,
    total_7d: 9,
    groups: [{ source: "command", name: "economy pay", message: "boom", count: 2, last_at: "2026-12-12T10:00:00Z", guilds: 1 }],
    recent: [{ occurred_at: "2026-12-12T10:00:00Z", source: "job", name: "alerts", guild_id: null, message: "x" }],
    per_day: [{ day: "2026-12-12", count: 3 }],
  };

  expect(parseDevErrors(ok)?.groups[0]).toMatchObject({ name: "economy pay", count: 2 });
  expect(parseDevErrors({ ...ok, groups: [{ ...ok.groups[0], source: "other" }] })).toBeNull();
  expect(parseDevErrors(null)).toBeNull();
});

test("parseDevCommands garde les commandes jamais utilisées", () => {
  const parsed = parseDevCommands({ commands: [{ command: "bot ping", ok: 0, failed: 0, avg_ms: null, last_used: null }], per_day: null });

  expect(parsed?.commands[0]).toEqual({ command: "bot ping", ok: 0, failed: 0, avgMs: null, lastUsed: null });
});

test("parseDevJobs, parseDevUptime et parseDevGuilds lisent la forme SQL", () => {
  expect(
    parseDevJobs({
      jobs: [
        {
          job: "alerts",
          interval_seconds: 1800,
          last_finished_at: null,
          last_duration_ms: 5,
          last_ok: true,
          runs: 2,
          failures: 0,
          late: true,
        },
      ],
    }),
  )?.toEqual([expect.objectContaining({ job: "alerts", late: true })]);
  expect(parseDevUptime({ down_now: false, uptime_30d: 99.5, days: [{ day: "2026-12-12", uptime: null }], gaps: [] })?.uptime30d).toBe(
    99.5,
  );
  expect(parseDevUptime({ uptime_30d: 1 })).toBeNull();

  const bucket = { guilds: 1, members: 10 };

  expect(parseDevGuilds({ small: bucket, medium: bucket, large: bucket, inactive_count: 0, largest: [], inactive: [] })?.small).toEqual(
    bucket,
  );
});

test("parseDevDatabase refuse une limite nulle", () => {
  expect(parseDevDatabase({ db_bytes: 10, limit_bytes: 0, tables: [], history: [] })).toBeNull();
  expect(parseDevDatabase({ db_bytes: 10, limit_bytes: 500, tables: [{ name: "t", bytes: 5 }], history: [] })?.tables[0]?.rows).toBe(0);
});

test("projectSaturation : inconnue, stable ou date de saturation", () => {
  const now = new Date("2026-12-12T00:00:00Z");
  const MB = 1_048_576;
  const grow = (perDay: number) => [10, 11, 12].map((d) => ({ day: `2026-12-${d}`, bytes: 100 * MB + (d - 10) * perDay * MB }));

  expect(projectSaturation(grow(1).slice(0, 2), 500 * MB, now)).toEqual({ kind: "unknown" });
  expect(projectSaturation(grow(0), 500 * MB, now)).toEqual({ kind: "stable" });
  expect(projectSaturation(grow(-1), 500 * MB, now)).toEqual({ kind: "stable" });

  const projected = projectSaturation(grow(10), 500 * MB, now);

  // 120 MB today, +10 MB a day: 38 days left.
  expect(projected).toMatchObject({ kind: "projected", date: "2027-01-19" });
  expect(projected.kind === "projected" && Math.round(projected.daysLeft)).toBe(38);
});

test("parseDevShards lit les shards et refuse un état inconnu", () => {
  const shard = { shard_id: 0, status: "ready", ping_ms: 42, guilds: 12, members: 3400, disconnects: 1, ready_at: "2026-12-13T10:00:00Z" };
  const ok = { updated_at: "2026-12-13T10:01:00Z", stale: false, shards: [shard] };

  expect(parseDevShards(ok)?.shards[0]).toEqual({
    shardId: 0,
    status: "ready",
    pingMs: 42,
    guilds: 12,
    members: 3400,
    disconnects: 1,
    readyAt: "2026-12-13T10:00:00Z",
  });
  expect(parseDevShards({ updated_at: null, stale: false, shards: [] })).toEqual({ updatedAt: null, stale: false, shards: [] });
  expect(parseDevShards({ ...ok, shards: [{ ...shard, status: "weird" }] })).toBeNull();
  expect(parseDevShards({ ...ok, stale: "no" })).toBeNull();
  expect(parseDevShards(null)).toBeNull();
});
