import { logger } from "@/shared/logger.ts";
import type { StaffAlerts } from "./staff-alerts.ts";
import type { CommandStatDelta, ErrorRow, ErrorSource, JobRun, ShardRow, TelemetryStore } from "./telemetry-store.ts";

/** Errors kept in memory between two writes, and written at most per minute: an error storm must not become a write storm. */
const MAX_PENDING_ERRORS = 200;
const MAX_ERRORS_PER_FLUSH = 50;
const MESSAGE_LIMIT = 200;

/**
 * A short, safe description of an error: its message with long digit runs (Discord identifiers) replaced, whitespace
 * collapsed and the length capped. Errors of the same kind then group together in the developer page, and no identifier or
 * message content ends up in the database.
 */
export function describeError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  const text = raw
    .replace(/\d{15,}/g, "<id>")
    .replace(/\s+/g, " ")
    .trim();

  return (text || "Unknown error").slice(0, MESSAGE_LIMIT);
}

const utcDay = (date: Date) => date.toISOString().slice(0, 10);

type JobState = {
  intervalSeconds: number;
  startedAt: Date;
  finishedAt: Date;
  durationMs: number;
  ok: boolean;
  error: string | null;
  runs: number;
  failures: number;
};

/**
 * What the developer page shows of the running bot: errors, command usage, background jobs, one heartbeat a minute and a
 * daily snapshot of growth. Everything is gathered in memory and written once a minute, and a write that fails is logged,
 * never thrown: telemetry must never break the bot it observes.
 */
export class TelemetryService {
  private errors: ErrorRow[] = [];
  private droppedErrors = 0;
  private readonly recorded = new WeakSet<object>();
  private commandStats = new Map<string, CommandStatDelta & { day: string }>();
  private jobs = new Map<string, JobState>();

  constructor(
    private readonly store: TelemetryStore,
    private readonly now: () => Date = () => new Date(),
    private readonly alerts: StaffAlerts | null = null,
  ) {}

  /**
   * Notes an error. The same error object is only noted once, so a failure caught at two levels (a command, then the event
   * that ran it) is not counted twice.
   */
  recordError(source: ErrorSource, name: string, error: unknown, guildId: string | null = null): void {
    if (typeof error === "object" && error !== null) {
      if (this.recorded.has(error)) {
        return;
      }

      this.recorded.add(error);
    }

    if (this.errors.length >= MAX_PENDING_ERRORS) {
      this.droppedErrors += 1;

      return;
    }

    const message = describeError(error);

    this.errors.push({ occurredAt: this.now(), source, name, guildId, message });
    this.alerts?.error(source, name, message, guildId);
  }

  /** A command finished: `ok` is false when it threw (a refusal, such as a missing role, is not a failure). */
  commandFinished(command: string, durationMs: number, ok: boolean): void {
    const day = utcDay(this.now());
    const key = `${day}|${command}`;
    const current = this.commandStats.get(key) ?? { day, command, ok: 0, failed: 0, totalMs: 0 };

    this.commandStats.set(key, {
      ...current,
      ok: current.ok + (ok ? 1 : 0),
      failed: current.failed + (ok ? 0 : 1),
      totalMs: current.totalMs + Math.max(0, Math.round(durationMs)),
    });
  }

  /**
   * Makes every command appear in today's usage, with zero uses if need be: a command nobody ever runs is then visible as
   * dead instead of missing.
   */
  declareCommands(commands: readonly string[]): void {
    const day = utcDay(this.now());

    for (const command of commands) {
      const key = `${day}|${command}`;

      if (!this.commandStats.has(key)) {
        this.commandStats.set(key, { day, command, ok: 0, failed: 0, totalMs: 0 });
      }
    }
  }

  /** Runs a background job and notes when it ran, how long it took and whether it failed. The error is thrown again. */
  async job<T>(name: string, intervalMs: number, run: () => Promise<T>): Promise<T> {
    const startedAt = this.now();

    try {
      const result = await run();

      this.noteJob(name, intervalMs, startedAt, null);

      return result;
    } catch (error) {
      this.noteJob(name, intervalMs, startedAt, error);
      this.recordError("job", name, error);

      throw error;
    }
  }

  private noteJob(name: string, intervalMs: number, startedAt: Date, error: unknown): void {
    const finishedAt = this.now();
    const previous = this.jobs.get(name);
    const failed = error !== null;

    this.jobs.set(name, {
      intervalSeconds: Math.max(1, Math.round(intervalMs / 1_000)),
      startedAt,
      finishedAt,
      durationMs: Math.max(0, finishedAt.getTime() - startedAt.getTime()),
      ok: !failed,
      error: failed ? describeError(error) : null,
      runs: (previous?.runs ?? 0) + 1,
      failures: (previous?.failures ?? 0) + (failed ? 1 : 0),
    });
  }

  /** Writes what was gathered, then the heartbeat. Called every minute. Counters stay pending when the write fails. */
  async flush(health: Readonly<{ pingMs: number | null; memoryMb: number; shards?: readonly ShardRow[] }>): Promise<void> {
    const now = this.now();
    const minute = new Date(Math.floor(now.getTime() / 60_000) * 60_000);

    await this.attempt("heartbeat", () => this.store.recordHeartbeat(minute, health.pingMs, health.memoryMb));

    if (health.shards && health.shards.length > 0) {
      const shards = health.shards;

      this.alerts?.shards(shards);
      await this.attempt("shards", () => this.store.replaceShards(shards, now));
    }

    if (this.errors.length > 0) {
      const batch = this.errors.slice(0, MAX_ERRORS_PER_FLUSH);

      if (await this.attempt("errors", () => this.store.recordErrors(batch))) {
        this.errors = this.errors.slice(batch.length);
      }
      if (this.droppedErrors > 0) {
        logger.warn("Errors dropped from the developer page (too many at once)", { dropped: this.droppedErrors });
        this.droppedErrors = 0;
      }
    }

    const byDay = new Map<string, CommandStatDelta[]>();

    for (const { day, ...delta } of this.commandStats.values()) {
      byDay.set(day, [...(byDay.get(day) ?? []), delta]);
    }

    for (const [day, deltas] of byDay) {
      if (!(await this.attempt("command usage", () => this.store.addCommandStats(day, deltas)))) {
        return;
      }

      for (const delta of deltas) {
        this.commandStats.delete(`${day}|${delta.command}`);
      }
    }

    const runs: JobRun[] = [...this.jobs].map(([job, state]) => ({ job, ...state }));

    if (runs.length > 0 && (await this.attempt("job runs", () => this.store.saveJobs(runs)))) {
      // The counters were added to the stored totals: start again from zero, keep the last run for the next write.
      for (const state of this.jobs.values()) {
        state.runs = 0;
        state.failures = 0;
      }
    }
  }

  /** Refreshes today's growth snapshot (servers, members, users, database size). Called every hour. */
  async snapshotGrowth(): Promise<void> {
    await this.attempt("growth snapshot", () => this.store.snapshotGrowth(utcDay(this.now())));

    const bytes = await this.store.databaseBytes().catch(() => null);

    if (bytes !== null) {
      this.alerts?.databaseSize(bytes);
    }
  }

  async purge(): Promise<void> {
    await this.attempt("purge", () => this.store.purge(this.now()));
  }

  private async attempt(what: string, write: () => Promise<void>): Promise<boolean> {
    try {
      await write();

      return true;
    } catch (error) {
      logger.warn(`Telemetry: could not write the ${what}`, { error: error instanceof Error ? error.message : String(error) });

      return false;
    }
  }
}
