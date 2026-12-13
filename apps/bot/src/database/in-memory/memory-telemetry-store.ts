import type { CommandStatDelta, ErrorRow, JobRun, ShardRow, TelemetryStore } from "@/domain/telemetry/telemetry-store.ts";

/** Stockage de développement et de test : perdu au redémarrage. */
export class MemoryTelemetryStore implements TelemetryStore {
  readonly errors: ErrorRow[] = [];
  readonly commandStats = new Map<string, { ok: number; failed: number; totalMs: number }>();
  readonly jobs = new Map<string, JobRun>();
  readonly heartbeats: Array<{ minute: Date; pingMs: number | null; memoryMb: number }> = [];
  readonly snapshots: string[] = [];
  shards: readonly ShardRow[] = [];

  async recordErrors(rows: readonly ErrorRow[]): Promise<void> {
    this.errors.push(...rows);
  }

  async addCommandStats(day: string, deltas: readonly CommandStatDelta[]): Promise<void> {
    for (const delta of deltas) {
      const key = `${day}|${delta.command}`;
      const current = this.commandStats.get(key) ?? { ok: 0, failed: 0, totalMs: 0 };

      this.commandStats.set(key, {
        ok: current.ok + delta.ok,
        failed: current.failed + delta.failed,
        totalMs: current.totalMs + delta.totalMs,
      });
    }
  }

  async saveJobs(runs: readonly JobRun[]): Promise<void> {
    for (const run of runs) {
      const previous = this.jobs.get(run.job);

      this.jobs.set(run.job, { ...run, runs: (previous?.runs ?? 0) + run.runs, failures: (previous?.failures ?? 0) + run.failures });
    }
  }

  async recordHeartbeat(minute: Date, pingMs: number | null, memoryMb: number): Promise<void> {
    if (!this.heartbeats.some((beat) => beat.minute.getTime() === minute.getTime())) {
      this.heartbeats.push({ minute, pingMs, memoryMb });
    }
  }

  async replaceShards(rows: readonly ShardRow[]): Promise<void> {
    this.shards = rows;
  }

  async snapshotGrowth(day: string): Promise<void> {
    this.snapshots.push(day);
  }

  async databaseBytes(): Promise<number | null> {
    return null;
  }

  async purge(): Promise<void> {}
}
