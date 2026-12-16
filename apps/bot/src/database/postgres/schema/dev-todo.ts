import { pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

/** Doit rester identique à `migrations/0064_dev_todo.sql` (les migrations font foi). */
export const devTodo = pgTable(
  "dev_todo",
  {
    guildId: text("guild_id").notNull(),
    memberId: text("member_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.guildId, table.memberId] })],
);
