import { boolean, index, integer, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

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
  logEdits: boolean("log_edits").notNull().default(true),
  logDeletes: boolean("log_deletes").notNull().default(true),
  logMembers: boolean("log_members").notNull().default(true),
  logVoice: boolean("log_voice").notNull().default(true),
  logRoles: boolean("log_roles").notNull().default(true),
  logChannels: boolean("log_channels").notNull().default(true),
  logEmojis: boolean("log_emojis").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
