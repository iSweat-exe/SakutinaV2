import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

/** Développeurs du bot, écrits par le bot. Doit rester identique à `migrations/0052_bot_developer.sql et 0070_dev_todo_assignee_size_deadline.sql` (les migrations font foi). */
export const botDeveloper = pgTable("bot_developer", {
  discordId: text("discord_id").primaryKey(),
  source: text("source").notNull(),
  /** Nom et photo lus par le bot sur Discord : de quoi afficher l'assigné d'une tâche dans le panneau. */
  displayName: text("display_name"),
  avatarUrl: text("avatar_url"),
  syncedAt: timestamp("synced_at", { withTimezone: true }).notNull().defaultNow(),
});
