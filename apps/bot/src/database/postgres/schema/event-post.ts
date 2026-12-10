import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

/** Doit rester identique à `migrations/0042_event_post.sql` (les migrations font foi). */
export const eventPost = pgTable("event_post", {
  guildId: text("guild_id").primaryKey(),
  channelId: text("channel_id").notNull(),
  messageId: text("message_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
