import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

/** Doit rester identique à `migrations/0060_bug_report.sql` (les migrations font foi). */
export const bugReport = pgTable(
  "bug_report",
  {
    id: uuid("id").primaryKey(),
    guildId: text("guild_id").notNull(),
    userId: text("user_id").notNull(),
    area: text("area").notNull().default("other"),
    title: text("title").notNull(),
    description: text("description").notNull(),
    steps: text("steps"),
    appVersion: text("app_version"),
    status: text("status").notNull().default("open"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    resolvedBy: text("resolved_by"),
  },
  (table) => [
    index("bug_report_status_idx").on(table.status, table.createdAt),
    index("bug_report_user_idx").on(table.userId, table.createdAt),
  ],
);
