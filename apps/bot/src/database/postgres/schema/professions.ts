import { index, integer, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

/** Doit rester identique à `migrations/0059_professions.sql` (les migrations font foi). */
export const professionMembership = pgTable(
  "profession_membership",
  {
    guildId: text("guild_id").notNull(),
    memberId: text("member_id").notNull(),
    professionId: text("profession_id").notNull(),
    xp: integer("xp").notNull().default(0),
    unlockedAt: timestamp("unlocked_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.guildId, table.memberId, table.professionId] })],
);

export const professionInventory = pgTable(
  "profession_inventory",
  {
    guildId: text("guild_id").notNull(),
    memberId: text("member_id").notNull(),
    itemId: text("item_id").notNull(),
    quantity: integer("quantity").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.guildId, table.memberId, table.itemId] })],
);

export const professionPlot = pgTable(
  "profession_plot",
  {
    guildId: text("guild_id").notNull(),
    memberId: text("member_id").notNull(),
    slot: integer("slot").notNull(),
    cropId: text("crop_id").notNull(),
    plantedAt: timestamp("planted_at", { withTimezone: true }).notNull(),
    readyAt: timestamp("ready_at", { withTimezone: true }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.guildId, table.memberId, table.slot] })],
);

export const professionMarket = pgTable(
  "profession_market",
  {
    guildId: text("guild_id").notNull(),
    itemId: text("item_id").notNull(),
    pressureMilli: integer("pressure_milli").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.guildId, table.itemId] })],
);

export const professionCast = pgTable(
  "profession_cast",
  {
    guildId: text("guild_id").notNull(),
    memberId: text("member_id").notNull(),
    state: text("state").notNull(),
    channelId: text("channel_id"),
    messageId: text("message_id"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    biteAt: timestamp("bite_at", { withTimezone: true }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (table) => [primaryKey({ columns: [table.guildId, table.memberId] }), index("profession_cast_state_idx").on(table.state, table.biteAt)],
);
