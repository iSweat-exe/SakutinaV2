import { boolean, index, integer, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

/**
 * Social : interactions, mariage, GIF. Doit rester identique à `migrations/0025_social.sql` (les migrations font foi).
 * Le mariage est global (sans `guild_id`) : voir la migration.
 */
export const socialSettings = pgTable("social_settings", {
  guildId: text("guild_id").primaryKey(),
  enabled: boolean("enabled").notNull().default(true),
  marriageEnabled: boolean("marriage_enabled").notNull().default(true),
  customGifsOnly: boolean("custom_gifs_only").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const socialAction = pgTable(
  "social_action",
  {
    guildId: text("guild_id").notNull(),
    action: text("action").notNull(),
    enabled: boolean("enabled").notNull(),
  },
  (table) => [primaryKey({ columns: [table.guildId, table.action] })],
);

export const socialGif = pgTable(
  "social_gif",
  {
    id: uuid("id").primaryKey(),
    guildId: text("guild_id").notNull(),
    action: text("action").notNull(),
    url: text("url").notNull(),
    addedBy: text("added_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("social_gif_unique_idx").on(table.guildId, table.action, table.url)],
);

export const socialCount = pgTable(
  "social_count",
  {
    guildId: text("guild_id").notNull(),
    memberId: text("member_id").notNull(),
    action: text("action").notNull(),
    count: integer("count").notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.guildId, table.memberId, table.action] }),
    index("social_count_member_idx").on(table.memberId),
  ],
);

export const marriage = pgTable("marriage", {
  id: uuid("id").primaryKey(),
  memberA: text("member_a").notNull(),
  memberB: text("member_b").notNull(),
  marriedAt: timestamp("married_at", { withTimezone: true }).notNull().defaultNow(),
  /** Dernière année dont l'anniversaire a été souhaité (migration 0027). */
  anniversaryNotifiedYear: integer("anniversary_notified_year"),
});

export const marriageMember = pgTable(
  "marriage_member",
  {
    memberId: text("member_id").primaryKey(),
    marriageId: uuid("marriage_id")
      .notNull()
      .references(() => marriage.id, { onDelete: "cascade" }),
  },
  (table) => [index("marriage_member_marriage_idx").on(table.marriageId)],
);
