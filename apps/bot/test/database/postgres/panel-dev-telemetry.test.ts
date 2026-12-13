import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { PostgresDeveloperStore } from "@/database/postgres/repositories/postgres-developer-store.ts";
import { PostgresTelemetryStore } from "@/database/postgres/repositories/postgres-telemetry-store.ts";
import { actAs, installFakeSupabaseAuth } from "../../support/fake-supabase.ts";

const DEV = "11111111-1111-1111-1111-111111111111";
let client: PGlite;
let telemetry: PostgresTelemetryStore;

const call = async <T>(name: string): Promise<T> => {
  await actAs(client, DEV);

  return (await client.query<Record<string, T>>(`SELECT ${name}() AS value`)).rows[0]!["value"] as T;
};

beforeAll(async () => {
  client = new PGlite();
  const db = drizzle(client) as unknown as Database;

  await migrate(db);
  await installFakeSupabaseAuth(client);
  await new PostgresDeveloperStore(db).replace([{ discordId: "d-dev", source: "application" }], new Date());
  telemetry = new PostgresTelemetryStore(db);
  await client.exec(`
    INSERT INTO auth.identities VALUES ('${DEV}', 'discord', 'd-dev');
    INSERT INTO bot_guild (guild_id, name, owner_id, member_count, human_count, joined_at) VALUES
      ('small', 'Petit', 'x', 20, 18, now()), ('medium', 'Moyen', 'x', 400, 380, now()), ('large', 'Grand', 'x', 5000, 4800, now());
    INSERT INTO activity_daily (guild_id, member_id, day, messages) VALUES
      ('small', 'u1', current_date - 40, 1), ('medium', 'u2', current_date, 1), ('large', 'u3', current_date - 2, 1);
  `);
});

afterAll(async () => {
  await client.close();
});

test("les erreurs sont regroupées, les plus fréquentes en tête", async () => {
  const at = new Date();

  await telemetry.recordErrors([
    { occurredAt: at, source: "command", name: "economy pay", guildId: "medium", message: "Unknown Message" },
    { occurredAt: at, source: "command", name: "economy pay", guildId: "large", message: "Unknown Message" },
    { occurredAt: at, source: "job", name: "market quote", guildId: null, message: "timeout" },
  ]);

  const errors = await call<{ total_24h: number; groups: Array<{ name: string; count: number }>; recent: unknown[] }>("panel_dev_errors");

  expect(errors.total_24h).toBe(3);
  expect(errors.groups.map((group) => [group.name, group.count])).toEqual([
    ["economy pay", 2],
    ["market quote", 1],
  ]);
  expect(errors.recent).toHaveLength(3);
});

test("les commandes : usage, échecs et commandes jamais utilisées à zéro", async () => {
  await telemetry.addCommandStats(new Date().toISOString().slice(0, 10), [
    { command: "economy pay", ok: 8, failed: 2, totalMs: 1000 },
    { command: "bot ping", ok: 0, failed: 0, totalMs: 0 },
  ]);

  const { commands } = await call<{ commands: Array<{ command: string; ok: number; failed: number }> }>("panel_dev_commands");

  expect(commands.find((row) => row.command === "economy pay")).toMatchObject({ ok: 8, failed: 2 });
  expect(commands.find((row) => row.command === "bot ping")).toMatchObject({ ok: 0, failed: 0 });
});

test("une tâche qui n'a pas tourné depuis plus de trois fois son intervalle est en retard", async () => {
  const now = new Date();
  const old = new Date(now.getTime() - 3 * 3600_000);

  await telemetry.saveJobs([
    { job: "fresh", intervalSeconds: 60, startedAt: now, finishedAt: now, durationMs: 12, ok: true, error: null, runs: 1, failures: 0 },
    { job: "stale", intervalSeconds: 600, startedAt: old, finishedAt: old, durationMs: 40, ok: true, error: null, runs: 1, failures: 0 },
  ]);

  const { jobs } = await call<{ jobs: Array<{ job: string; late: boolean }> }>("panel_dev_jobs");

  expect(jobs.find((row) => row.job === "fresh")?.late).toBe(false);
  expect(jobs.find((row) => row.job === "stale")?.late).toBe(true);
});

test("la disponibilité signale un trou entre deux battements", async () => {
  const base = Math.floor(Date.now() / 60_000) * 60_000;

  for (const offset of [-30, -29, -28, -10, -9]) {
    await telemetry.recordHeartbeat(new Date(base + offset * 60_000), 40, 100);
  }

  const uptime = await call<{ gaps: Array<{ minutes: number }>; uptime_30d: number }>("panel_dev_uptime");

  expect(uptime.gaps.map((gap) => gap.minutes)).toEqual([18]);
  expect(uptime.uptime_30d).toBeGreaterThan(0);
});

test("la croissance et la base : l'instantané du jour est écrit une seule fois et la taille est lue", async () => {
  const day = new Date().toISOString().slice(0, 10);

  await telemetry.snapshotGrowth(day);
  await telemetry.snapshotGrowth(day);

  const growth = await call<{ days: Array<{ guilds: number; members: number }> }>("panel_dev_growth");
  const database = await call<{ db_bytes: number; limit_bytes: number; tables: Array<{ name: string }> }>("panel_dev_database");

  expect(growth.days).toEqual([expect.objectContaining({ guilds: 3, members: 5420 })]);
  expect(database.db_bytes).toBeGreaterThan(0);
  expect(database.limit_bytes).toBe(524_288_000);
  expect(database.tables.length).toBeGreaterThan(0);
});

test("les serveurs sont répartis par taille et les inactifs depuis 14 jours repérés", async () => {
  const guilds = await call<{
    small: { guilds: number };
    medium: { guilds: number };
    large: { guilds: number };
    inactive_count: number;
    inactive: Array<{ id: string }>;
  }>("panel_dev_guilds");

  expect([guilds.small.guilds, guilds.medium.guilds, guilds.large.guilds]).toEqual([1, 1, 1]);
  expect(guilds.inactive.map((guild) => guild.id)).toEqual(["small"]);
  expect(guilds.inactive_count).toBe(1);
});

test("les shards : l'état courant remplace le précédent et les shards disparus sont retirés", async () => {
  const at = new Date();
  const shard = (shardId: number, status: "ready" | "reconnecting", guilds: number) => ({
    shardId,
    status,
    pingMs: 50 + shardId,
    guilds,
    members: guilds * 100,
    disconnects: shardId,
    readyAt: at,
  });

  await telemetry.replaceShards([shard(0, "ready", 900), shard(1, "ready", 700), shard(2, "reconnecting", 10)], at);
  await telemetry.replaceShards([shard(0, "ready", 950), shard(1, "reconnecting", 700)], at);

  const shards = await call<{
    stale: boolean;
    shards: Array<{ shard_id: number; status: string; guilds: number; members: number; ping_ms: number | null }>;
  }>("panel_dev_shards");

  expect(shards.stale).toBe(false);
  expect(shards.shards.map((row) => [row.shard_id, row.status, row.guilds])).toEqual([
    [0, "ready", 950],
    [1, "reconnecting", 700],
  ]);
  expect(shards.shards[0]).toMatchObject({ members: 95_000, ping_ms: 50 });
});

test("les shards sont périmés quand plus rien n'est écrit depuis plus de trois minutes", async () => {
  const old = new Date(Date.now() - 10 * 60_000);

  await telemetry.replaceShards([{ shardId: 0, status: "ready", pingMs: null, guilds: 1, members: 1, disconnects: 0, readyAt: null }], old);

  const shards = await call<{ stale: boolean; shards: unknown[] }>("panel_dev_shards");

  expect(shards.stale).toBe(true);
  expect(shards.shards).toHaveLength(1);
});

test("la vue d'ensemble reprend les alertes", async () => {
  const overview = await call<{ errors_24h: number; jobs_late: number; db_bytes: number }>("panel_dev_overview");

  expect(overview).toMatchObject({ errors_24h: 3, jobs_late: 1 });
  expect(overview.db_bytes).toBeGreaterThan(0);
});

test("la purge efface les erreurs de plus de 30 jours", async () => {
  await telemetry.recordErrors([
    { occurredAt: new Date(Date.now() - 31 * 86_400_000), source: "event", name: "x", guildId: null, message: "old" },
  ]);
  await telemetry.purge(new Date());

  const count = (await client.query<{ n: number }>("SELECT count(*)::int AS n FROM bot_error WHERE message = 'old'")).rows[0]!.n;

  expect(count).toBe(0);
});
