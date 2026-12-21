import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

/** Doit rester identique à `migrations/0080_bot_instance_lease.sql` (les migrations font foi). */
export const botInstanceLease = pgTable("bot_instance_lease", {
  name: text("name").primaryKey(),
  holder: text("holder").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});
