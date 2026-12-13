export type ErrorSource = "command" | "component" | "event" | "job";

export type ErrorRow = Readonly<{
  occurredAt: Date;
  source: ErrorSource;
  /** Command path (« economy shop »), component namespace, event or job name. */
  name: string;
  guildId: string | null;
  /** Already scrubbed and shortened: see `describeError`. */
  message: string;
}>;

/** What a command did since the last write: counts and total handling time, to be added to the day's totals. */
export type CommandStatDelta = Readonly<{ command: string; ok: number; failed: number; totalMs: number }>;

export type JobRun = Readonly<{
  job: string;
  intervalSeconds: number;
  startedAt: Date;
  finishedAt: Date;
  durationMs: number;
  ok: boolean;
  error: string | null;
  /** Runs and failures since the last write, added to the stored totals. */
  runs: number;
  failures: number;
}>;

export type ShardStatus = "ready" | "connecting" | "reconnecting" | "disconnected" | "idle";

/** One gateway shard as the developer page shows it: counts only, never a member or a message. */
export type ShardRow = Readonly<{
  shardId: number;
  status: ShardStatus;
  pingMs: number | null;
  guilds: number;
  members: number;
  /** Disconnections since the bot started. */
  disconnects: number;
  /** When the shard last became ready, `null` while it has not. */
  readyAt: Date | null;
}>;

/** Persistence of what the developer page shows. Nothing here holds message content or a member identifier. */
export interface TelemetryStore {
  recordErrors(rows: readonly ErrorRow[]): Promise<void>;

  /** Adds to the day's counters (`day` is a UTC `YYYY-MM-DD`). */
  addCommandStats(day: string, deltas: readonly CommandStatDelta[]): Promise<void>;

  saveJobs(runs: readonly JobRun[]): Promise<void>;

  /** One row per minute while the bot runs: a missing minute is a minute the bot was not running. */
  recordHeartbeat(minute: Date, pingMs: number | null, memoryMb: number): Promise<void>;

  /** Replaces the current state of the shards: shards that are no longer listed are removed. */
  replaceShards(rows: readonly ShardRow[], at: Date): Promise<void>;

  /** Writes (or refreshes) the day's snapshot: servers, members, distinct users and database size. */
  snapshotGrowth(day: string): Promise<void>;

  /** Current size of the database, `null` when it cannot be known (in-memory storage). */
  databaseBytes(): Promise<number | null>;

  /** Retention: errors and heartbeats 30 days, command usage 90 days. */
  purge(now: Date): Promise<void>;
}
