import { pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

/** Doit rester identique à `migrations/0055_activity_cosmetic.sql` (les migrations font foi). */
export const activityCosmetic = pgTable(
  "activity_cosmetic",
  {
    guildId: text("guild_id").notNull(),
    memberId: text("member_id").notNull(),
    item: text("item").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.guildId, table.memberId, table.item] })],
);
