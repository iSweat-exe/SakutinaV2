import { bigint, boolean, date, index, integer, pgTable, primaryKey, smallint, text, timestamp, uuid } from "drizzle-orm/pg-core";

/** Doit rester identique à `migrations/0071_engagement.sql` (les migrations font foi). */
export const engagementSettings = pgTable("engagement_settings", {
  guildId: text("guild_id").primaryKey(),
  starboardChannelId: text("starboard_channel_id"),
  starboardThreshold: integer("starboard_threshold").notNull().default(3),
  starboardEmoji: text("starboard_emoji").notNull().default("⭐"),
  birthdayChannelId: text("birthday_channel_id"),
  birthdayRoleId: text("birthday_role_id"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const stickyMessage = pgTable(
  "sticky_message",
  {
    guildId: text("guild_id").notNull(),
    channelId: text("channel_id").notNull(),
    content: text("content").notNull(),
    lastMessageId: text("last_message_id"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.guildId, table.channelId] })],
);

export const memberBirthday = pgTable(
  "member_birthday",
  {
    guildId: text("guild_id").notNull(),
    memberId: text("member_id").notNull(),
    month: smallint("month").notNull(),
    day: smallint("day").notNull(),
    year: smallint("year"),
    lastCelebrated: date("last_celebrated", { mode: "string" }),
    roleGiven: boolean("role_given").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.guildId, table.memberId] }), index("member_birthday_date_idx").on(table.month, table.day)],
);

export const starboardPost = pgTable(
  "starboard_post",
  {
    guildId: text("guild_id").notNull(),
    sourceMessageId: text("source_message_id").notNull(),
    boardMessageId: text("board_message_id").notNull(),
    stars: integer("stars").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.guildId, table.sourceMessageId] })],
);

export const giveaway = pgTable(
  "giveaway",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    guildId: text("guild_id").notNull(),
    channelId: text("channel_id").notNull(),
    messageId: text("message_id"),
    hostId: text("host_id").notNull(),
    prize: text("prize").notNull(),
    coins: bigint("coins", { mode: "number" }).notNull().default(0),
    winners: smallint("winners").notNull(),
    requiredRoleId: text("required_role_id"),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    status: text("status").notNull().default("open"),
    winnerIds: text("winner_ids").array().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("giveaway_guild_idx").on(table.guildId, table.status)],
);

export const giveawayEntry = pgTable(
  "giveaway_entry",
  {
    giveawayId: uuid("giveaway_id")
      .notNull()
      .references(() => giveaway.id, { onDelete: "cascade" }),
    guildId: text("guild_id").notNull(),
    memberId: text("member_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.giveawayId, table.memberId] }),
    index("giveaway_entry_member_idx").on(table.guildId, table.memberId),
  ],
);
