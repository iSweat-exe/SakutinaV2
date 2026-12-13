import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

/** Doit rester identique à `migrations/0056_counting.sql` (les migrations font foi). */
export const countingSettings = pgTable("counting_settings", {
  guildId: text("guild_id").primaryKey(),
  channelId: text("channel_id").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
