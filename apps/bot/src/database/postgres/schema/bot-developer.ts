import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

/** Développeurs du bot, écrits par le bot. Doit rester identique à `migrations/0052_bot_developer.sql` (les migrations font foi). */
export const botDeveloper = pgTable("bot_developer", {
  discordId: text("discord_id").primaryKey(),
  source: text("source").notNull(),
  syncedAt: timestamp("synced_at", { withTimezone: true }).notNull().defaultNow(),
});
