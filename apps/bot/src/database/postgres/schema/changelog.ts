import { boolean, date, integer, jsonb, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

/** Journal des nouveautés. Doit rester identique à `migrations/0041_changelog.sql` (les migrations font foi). */
export const changelogEntry = pgTable("changelog_entry", {
  version: text("version").primaryKey(),
  releasedOn: date("released_on", { mode: "string" }).notNull(),
  title: text("title").notNull(),
  items: jsonb("items").$type<string[]>().notNull().default([]),
  sort: integer("sort").notNull().default(0),
});

/** Par serveur : l'annonce est-elle ouverte, et dans quel salon. */
export const changelogSettings = pgTable("changelog_settings", {
  guildId: text("guild_id").primaryKey(),
  enabled: boolean("enabled").notNull().default(false),
  channelId: text("channel_id"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Les versions déjà annoncées sur un serveur. */
export const changelogPosted = pgTable(
  "changelog_posted",
  {
    guildId: text("guild_id").notNull(),
    version: text("version").notNull(),
    postedAt: timestamp("posted_at", { withTimezone: true }).notNull().defaultNow(),
    channelId: text("channel_id"),
    messageId: text("message_id"),
  },
  (table) => [primaryKey({ columns: [table.guildId, table.version] })],
);
