import { sql } from "drizzle-orm";
import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

/** Doit rester identique à `migrations/0064_dev_todo.sql, 0066_dev_todo_links.sql et 0070_dev_todo_assignee_size_deadline.sql` (les migrations font foi). */
export const devTodo = pgTable(
  "dev_todo",
  {
    id: uuid("id").primaryKey(),
    title: text("title").notNull(),
    description: text("description"),
    /** `todo`, `doing` ou `done`. */
    status: text("status").notNull().default("todo"),
    /** `low`, `normal`, `high` ou `urgent`. */
    priority: text("priority").notNull().default("normal"),
    /** `small`, `medium`, `xl` ou `xxl`. */
    size: text("size").notNull().default("medium"),
    deadline: timestamp("deadline", { withTimezone: true }),
    /** Un développeur du bot (`bot_developer`), sans clé étrangère : cette table est réécrite à chaque synchronisation. */
    assigneeDiscordId: text("assignee_discord_id"),
    reminded24hAt: timestamp("reminded_24h_at", { withTimezone: true }),
    reminded1hAt: timestamp("reminded_1h_at", { withTimezone: true }),
    remindedLateAt: timestamp("reminded_late_at", { withTimezone: true }),
    dependsOn: uuid("depends_on")
      .array()
      .notNull()
      .default(sql`'{}'`),
    createdBy: text("created_by").notNull(),
    updatedBy: text("updated_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("dev_todo_status_idx").on(table.status, table.updatedAt),
    index("dev_todo_deadline_idx")
      .on(table.deadline)
      .where(sql`status <> 'done' AND deadline IS NOT NULL AND assignee_discord_id IS NOT NULL AND reminded_late_at IS NULL`),
  ],
);
