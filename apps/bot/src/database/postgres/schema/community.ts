import { boolean, index, integer, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { LOG_EVENTS } from "@/domain/community/community-types.ts";
import { EVENT_KINDS } from "@/domain/community/random-events.ts";

/**
 * Communauté : suggestions, vocaux temporaires, journal de messages. Doit rester identique à
 * `migrations/0028_community.sql` (les migrations font foi).
 */
export const guildVoiceChannel = pgTable(
  "guild_voice_channel",
  {
    guildId: text("guild_id").notNull(),
    channelId: text("channel_id").notNull(),
    name: text("name").notNull(),
    category: text("category"),
    position: integer("position").notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.guildId, table.channelId] })],
);

export const suggestionSettings = pgTable("suggestion_settings", {
  guildId: text("guild_id").primaryKey(),
  enabled: boolean("enabled").notNull().default(false),
  channelId: text("channel_id"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const suggestion = pgTable(
  "suggestion",
  {
    id: uuid("id").primaryKey(),
    guildId: text("guild_id").notNull(),
    authorId: text("author_id").notNull(),
    channelId: text("channel_id").notNull(),
    messageId: text("message_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("suggestion_author_idx").on(table.guildId, table.authorId, table.createdAt),
    index("suggestion_message_idx").on(table.messageId),
  ],
);

export const tempVoiceSettings = pgTable("temp_voice_settings", {
  guildId: text("guild_id").primaryKey(),
  enabled: boolean("enabled").notNull().default(false),
  hubChannelId: text("hub_channel_id"),
  nameTemplate: text("name_template").notNull().default("{user}"),
  userLimit: integer("user_limit").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const tempVoice = pgTable(
  "temp_voice",
  {
    channelId: text("channel_id").primaryKey(),
    guildId: text("guild_id").notNull(),
    ownerId: text("owner_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("temp_voice_guild_idx").on(table.guildId)],
);

export const messageLogSettings = pgTable("message_log_settings", {
  guildId: text("guild_id").primaryKey(),
  enabled: boolean("enabled").notNull().default(false),
  channelId: text("channel_id"),
  /** Les événements journalisés (valeurs de `LOG_EVENTS`, validées en base). Colonne ajoutée par `0029_server_log.sql`. */
  logEvents: text("log_events")
    .array()
    .notNull()
    .default([...LOG_EVENTS]),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Événements aléatoires du bot. Doit rester identique à `migrations/0031_random_events.sql`. */
export const randomEventSettings = pgTable("random_event_settings", {
  guildId: text("guild_id").primaryKey(),
  enabled: boolean("enabled").notNull().default(false),
  channelId: text("channel_id"),
  intervalMinutes: integer("interval_minutes").notNull().default(60),
  kinds: text("kinds")
    .array()
    .notNull()
    .default([...EVENT_KINDS]),
  moneyReward: integer("money_reward").notNull().default(100),
  xpReward: integer("xp_reward").notNull().default(50),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Points d'expérience d'un membre sur un serveur, gagnés en remportant des événements. Effacés par `/me forget`. */
export const memberXp = pgTable(
  "member_xp",
  {
    guildId: text("guild_id").notNull(),
    memberId: text("member_id").notNull(),
    xp: integer("xp").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    /** Dernier niveau dont la récompense a été versée (un niveau ne paie qu'une fois). */
    rewardedLevel: integer("rewarded_level").notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.guildId, table.memberId] }), index("member_xp_rank_idx").on(table.guildId, table.xp.desc())],
);
