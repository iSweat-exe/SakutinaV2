import { index, integer, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

/**
 * Social, suite : compteurs donnés, refus et blocages. Doit rester identique à `migrations/0027_social_extras.sql`
 * (les migrations font foi). `guild_id` porte aussi les conversations privées (`dm:<salon>`), comme `social_count`.
 */
export const socialGiven = pgTable(
  "social_given",
  {
    guildId: text("guild_id").notNull(),
    memberId: text("member_id").notNull(),
    action: text("action").notNull(),
    count: integer("count").notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.guildId, table.memberId, table.action] }),
    index("social_given_member_idx").on(table.memberId),
  ],
);

export const socialOptout = pgTable("social_optout", {
  memberId: text("member_id").primaryKey(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const socialBlock = pgTable(
  "social_block",
  {
    memberId: text("member_id").notNull(),
    blockedId: text("blocked_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.memberId, table.blockedId] }),
    index("social_block_blocked_idx").on(table.blockedId),
  ],
);
