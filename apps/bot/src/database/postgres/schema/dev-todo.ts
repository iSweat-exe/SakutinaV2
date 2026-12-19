import { sql } from "drizzle-orm";
import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

/** Doit rester identique à `migrations/0064_dev_todo.sql et 0066_dev_todo_links.sql` (les migrations font foi). */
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
    assignee: text("assignee"),
    dependsOn: uuid("depends_on")
      .array()
      .notNull()
      .default(sql`'{}'`),
    createdBy: text("created_by").notNull(),
    updatedBy: text("updated_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("dev_todo_status_idx").on(table.status, table.updatedAt)],
);
