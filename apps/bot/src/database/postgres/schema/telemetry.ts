import { bigint, bigserial, boolean, date, index, integer, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

/** Télémétrie du bot pour la page /dev. Doit rester identique à `migrations/0054_dev_telemetry.sql` (les migrations font foi). */
export const botError = pgTable(
  "bot_error",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
    source: text("source").notNull(),
    name: text("name").notNull(),
    guildId: text("guild_id"),
    message: text("message").notNull(),
  },
  (table) => [index("bot_error_occurred_idx").on(table.occurredAt)],
);

export const botCommandStat = pgTable(
  "bot_command_stat",
  {
    day: date("day", { mode: "string" }).notNull(),
    command: text("command").notNull(),
    ok: integer("ok").notNull().default(0),
    failed: integer("failed").notNull().default(0),
    totalMs: bigint("total_ms", { mode: "number" }).notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.day, table.command] })],
);

export const botJobRun = pgTable("bot_job_run", {
  job: text("job").primaryKey(),
  intervalSeconds: integer("interval_seconds").notNull(),
  lastStartedAt: timestamp("last_started_at", { withTimezone: true }).notNull(),
  lastFinishedAt: timestamp("last_finished_at", { withTimezone: true }).notNull(),
  lastDurationMs: integer("last_duration_ms").notNull(),
  lastOk: boolean("last_ok").notNull(),
  lastError: text("last_error"),
  runs: bigint("runs", { mode: "number" }).notNull().default(0),
  failures: bigint("failures", { mode: "number" }).notNull().default(0),
});

export const botHeartbeat = pgTable("bot_heartbeat", {
  minute: timestamp("minute", { withTimezone: true }).primaryKey(),
  pingMs: integer("ping_ms"),
  memoryMb: integer("memory_mb").notNull(),
});

export const botGrowthDaily = pgTable("bot_growth_daily", {
  day: date("day", { mode: "string" }).primaryKey(),
  guilds: integer("guilds").notNull(),
  members: integer("members").notNull(),
  uniqueUsers: integer("unique_users").notNull(),
  dbBytes: bigint("db_bytes", { mode: "number" }),
});
