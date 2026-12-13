import { lt, notInArray, sql } from "drizzle-orm";

import type { CommandStatDelta, ErrorRow, JobRun, ShardRow, TelemetryStore } from "@/domain/telemetry/telemetry-store.ts";
import type { Database } from "../connection.ts";
import { botCommandStat, botError, botHeartbeat, botJobRun, botShard } from "../schema/index.ts";

const DAY_MS = 86_400_000;

/** Télémétrie du bot sur PostgreSQL : lue par les fonctions `panel_dev_*` du panneau. */
export class PostgresTelemetryStore implements TelemetryStore {
  constructor(private readonly db: Database) {}

  async recordErrors(rows: readonly ErrorRow[]): Promise<void> {
    if (rows.length === 0) {
      return;
    }

    await this.db.insert(botError).values(rows.map((row) => ({ ...row })));
  }

  async addCommandStats(day: string, deltas: readonly CommandStatDelta[]): Promise<void> {
    if (deltas.length === 0) {
      return;
    }

    await this.db
      .insert(botCommandStat)
      .values(deltas.map((delta) => ({ day, ...delta })))
      .onConflictDoUpdate({
        target: [botCommandStat.day, botCommandStat.command],
        set: {
          ok: sql`${botCommandStat.ok} + excluded.ok`,
          failed: sql`${botCommandStat.failed} + excluded.failed`,
          totalMs: sql`${botCommandStat.totalMs} + excluded.total_ms`,
        },
      });
  }

  async saveJobs(runs: readonly JobRun[]): Promise<void> {
    if (runs.length === 0) {
      return;
    }

    await this.db
      .insert(botJobRun)
      .values(
        runs.map((run) => ({
          job: run.job,
          intervalSeconds: run.intervalSeconds,
          lastStartedAt: run.startedAt,
          lastFinishedAt: run.finishedAt,
          lastDurationMs: run.durationMs,
          lastOk: run.ok,
          lastError: run.error,
          runs: run.runs,
          failures: run.failures,
        })),
      )
      .onConflictDoUpdate({
        target: botJobRun.job,
        set: {
          intervalSeconds: sql`excluded.interval_seconds`,
          lastStartedAt: sql`excluded.last_started_at`,
          lastFinishedAt: sql`excluded.last_finished_at`,
          lastDurationMs: sql`excluded.last_duration_ms`,
          lastOk: sql`excluded.last_ok`,
          lastError: sql`excluded.last_error`,
          runs: sql`${botJobRun.runs} + excluded.runs`,
          failures: sql`${botJobRun.failures} + excluded.failures`,
        },
      });
  }

  async recordHeartbeat(minute: Date, pingMs: number | null, memoryMb: number): Promise<void> {
    await this.db.insert(botHeartbeat).values({ minute, pingMs, memoryMb }).onConflictDoNothing();
  }

  async replaceShards(rows: readonly ShardRow[], at: Date): Promise<void> {
    if (rows.length === 0) {
      return;
    }

    await this.db.transaction(async (tx) => {
      await tx
        .insert(botShard)
        .values(rows.map((row) => ({ ...row, updatedAt: at })))
        .onConflictDoUpdate({
          target: botShard.shardId,
          set: {
            status: sql`excluded.status`,
            pingMs: sql`excluded.ping_ms`,
            guilds: sql`excluded.guilds`,
            members: sql`excluded.members`,
            disconnects: sql`excluded.disconnects`,
            readyAt: sql`excluded.ready_at`,
            updatedAt: sql`excluded.updated_at`,
          },
        });
      await tx.delete(botShard).where(
        notInArray(
          botShard.shardId,
          rows.map((row) => row.shardId),
        ),
      );
    });
  }

  async snapshotGrowth(day: string): Promise<void> {
    await this.db.execute(sql`
      INSERT INTO bot_growth_daily (day, guilds, members, unique_users, db_bytes)
      SELECT
        ${day}::date,
        (SELECT count(*) FROM bot_guild),
        (SELECT coalesce(sum(member_count), 0) FROM bot_guild),
        (SELECT count(DISTINCT member_id) FROM member_profile WHERE left_at IS NULL),
        pg_database_size(current_database())
      ON CONFLICT (day) DO UPDATE SET
        guilds = excluded.guilds,
        members = excluded.members,
        unique_users = excluded.unique_users,
        db_bytes = excluded.db_bytes
    `);
  }

  async databaseBytes(): Promise<number | null> {
    const result = await this.db.execute(sql`SELECT pg_database_size(current_database())::text AS bytes`);
    // postgres-js returns an array, PGlite an object holding `rows`.
    const rows = (Array.isArray(result) ? result : (result as { rows: unknown[] }).rows) as Array<{ bytes: string }>;

    return rows[0] ? Number(rows[0].bytes) : null;
  }

  async purge(now: Date): Promise<void> {
    await this.db.delete(botError).where(lt(botError.occurredAt, new Date(now.getTime() - 30 * DAY_MS)));
    await this.db.delete(botHeartbeat).where(lt(botHeartbeat.minute, new Date(now.getTime() - 30 * DAY_MS)));
    await this.db.delete(botCommandStat).where(lt(botCommandStat.day, new Date(now.getTime() - 90 * DAY_MS).toISOString().slice(0, 10)));
  }
}
