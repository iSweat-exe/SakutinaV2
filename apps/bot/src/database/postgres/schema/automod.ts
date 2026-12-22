import { boolean, date, index, integer, pgTable, primaryKey, serial, text, timestamp } from "drizzle-orm/pg-core";

/** Must stay identical to `migrations/0086_automod_ladder_filters.sql`. */
export const automodFilter = pgTable(
  "automod_filter",
  {
    id: serial("id").primaryKey(),
    guildId: text("guild_id").notNull(),
    name: text("name").notNull(),
    pattern: text("pattern").notNull(),
    channelMode: text("channel_mode").notNull().default("all"),
    channelIds: text("channel_ids").array().notNull().default([]),
    roleMode: text("role_mode").notNull().default("all"),
    roleIds: text("role_ids").array().notNull().default([]),
    action: text("action").notNull().default("ladder"),
    enabled: boolean("enabled").notNull().default(true),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("automod_filter_guild_idx").on(table.guildId)],
);

/** One handled message, without its content. */
export const automodOffence = pgTable(
  "automod_offence",
  {
    id: serial("id").primaryKey(),
    guildId: text("guild_id").notNull(),
    memberId: text("member_id").notNull(),
    rule: text("rule").notNull(),
    filterId: integer("filter_id"),
    channelId: text("channel_id").notNull(),
    outcome: text("outcome").notNull(),
    minutes: integer("minutes"),
    ladder: boolean("ladder").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    index("automod_offence_member_idx").on(table.guildId, table.memberId, table.createdAt),
    index("automod_offence_guild_idx").on(table.guildId, table.createdAt),
    index("automod_offence_age_idx").on(table.createdAt),
  ],
);

export const automodDaily = pgTable(
  "automod_daily",
  {
    guildId: text("guild_id").notNull(),
    day: date("day").notNull(),
    checked: integer("checked").notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.guildId, table.day] })],
);
