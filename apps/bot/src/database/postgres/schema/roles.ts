import { boolean, index, integer, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

/** Rôles temporaires et attributions de masse. Doit rester identique à `migrations/0081_temporary_and_mass_roles.sql`. */
export const roleGrant = pgTable(
  "role_grant",
  {
    guildId: text("guild_id").notNull(),
    memberId: text("member_id").notNull(),
    roleId: text("role_id").notNull(),
    source: text("source").$type<"command" | "mass" | "menu" | "shop">().notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull(),
    attempts: integer("attempts").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.guildId, table.memberId, table.roleId] }),
    index("role_grant_due_idx").on(table.nextAttemptAt),
    index("role_grant_guild_expiry_idx").on(table.guildId, table.expiresAt),
    index("role_grant_role_idx").on(table.guildId, table.roleId),
  ],
);

export const roleJob = pgTable(
  "role_job",
  {
    id: uuid("id").primaryKey(),
    guildId: text("guild_id").notNull(),
    roleId: text("role_id").notNull(),
    sourceRoleId: text("source_role_id"),
    includeBots: boolean("include_bots").notNull().default(false),
    durationSeconds: integer("duration_seconds"),
    requestedBy: text("requested_by").notNull(),
    channelId: text("channel_id").notNull(),
    messageId: text("message_id"),
    status: text("status").$type<"running" | "done" | "cancelled" | "failed">().notNull().default("running"),
    failure: text("failure").$type<"missing_role" | "unsafe_role" | "missing_source" | "discord">(),
    cursorMemberId: text("cursor_member_id"),
    total: integer("total").notNull().default(0),
    processed: integer("processed").notNull().default(0),
    added: integer("added").notNull().default(0),
    skipped: integer("skipped").notNull().default(0),
    failed: integer("failed").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("role_job_running_idx")
      .on(table.guildId)
      .where(sql`status = 'running'`),
    index("role_job_queue_idx")
      .on(table.updatedAt)
      .where(sql`status = 'running'`),
  ],
);
