import { boolean, date, index, integer, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

/** Outils de serveur (tickets, accueil, panneaux de rôles, messages personnalisés). Doit rester identique à `migrations/0048_server_tools.sql`. */
export const guildRole = pgTable(
  "guild_role",
  {
    guildId: text("guild_id").notNull(),
    roleId: text("role_id").notNull(),
    name: text("name").notNull(),
    color: integer("color").notNull().default(0),
    position: integer("position").notNull().default(0),
    assignable: boolean("assignable").notNull().default(false),
  },
  (table) => [primaryKey({ columns: [table.guildId, table.roleId] })],
);

export const guildCategory = pgTable(
  "guild_category",
  {
    guildId: text("guild_id").notNull(),
    categoryId: text("category_id").notNull(),
    name: text("name").notNull(),
    position: integer("position").notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.guildId, table.categoryId] })],
);

export const ticketSettings = pgTable("ticket_settings", {
  guildId: text("guild_id").primaryKey(),
  enabled: boolean("enabled").notNull().default(false),
  categoryId: text("category_id"),
  supportRoleIds: text("support_role_ids").array().notNull().default([]),
  logChannelId: text("log_channel_id"),
  maxOpen: integer("max_open").notNull().default(1),
  panelTitle: text("panel_title").notNull().default("Support"),
  panelText: text("panel_text")
    .notNull()
    .default("Un souci, une question ? Ouvrez un ticket : l'équipe vous répondra dans un salon privé."),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const ticket = pgTable(
  "ticket",
  {
    id: uuid("id").primaryKey(),
    guildId: text("guild_id").notNull(),
    number: integer("number").notNull(),
    channelId: text("channel_id").notNull(),
    openerId: text("opener_id").notNull(),
    status: text("status").$type<"open" | "closed">().notNull().default("open"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    closedBy: text("closed_by"),
  },
  (table) => [
    uniqueIndex("ticket_number_idx").on(table.guildId, table.number),
    uniqueIndex("ticket_channel_idx").on(table.channelId),
    index("ticket_opener_idx").on(table.guildId, table.openerId, table.status),
  ],
);

export const onboardingSettings = pgTable("onboarding_settings", {
  guildId: text("guild_id").primaryKey(),
  welcomeEnabled: boolean("welcome_enabled").notNull().default(false),
  welcomeChannelId: text("welcome_channel_id"),
  welcomeMessage: text("welcome_message").notNull().default("Bienvenue {user} sur {server} ! Vous êtes le membre n°{count}."),
  farewellEnabled: boolean("farewell_enabled").notNull().default(false),
  farewellChannelId: text("farewell_channel_id"),
  farewellMessage: text("farewell_message").notNull().default("{name} a quitté {server}."),
  dmEnabled: boolean("dm_enabled").notNull().default(false),
  dmMessage: text("dm_message").notNull().default("Bienvenue sur {server} ! Prenez le temps de lire les règles."),
  autoRoleIds: text("auto_role_ids").array().notNull().default([]),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const rolePanel = pgTable(
  "role_panel",
  {
    id: uuid("id").primaryKey(),
    guildId: text("guild_id").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    channelId: text("channel_id").notNull(),
    messageId: text("message_id"),
    mode: text("mode").$type<"toggle" | "add" | "remove" | "single">().notNull().default("toggle"),
    status: text("status").$type<"draft" | "pending" | "posted" | "failed" | "removing">().notNull().default("pending"),
    kind: text("kind").$type<"reaction" | "button" | "select">().notNull().default("button"),
    maxRoles: integer("max_roles").notNull().default(0),
    postedChannelId: text("posted_channel_id"),
    repost: boolean("repost").notNull().default(false),
    revision: integer("revision").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("role_panel_guild_idx").on(table.guildId), index("role_panel_status_idx").on(table.status)],
);

export const rolePanelItem = pgTable(
  "role_panel_item",
  {
    panelId: uuid("panel_id")
      .notNull()
      .references(() => rolePanel.id, { onDelete: "cascade" }),
    roleId: text("role_id").notNull(),
    label: text("label").notNull(),
    position: integer("position").notNull().default(0),
    durationSeconds: integer("duration_seconds"),
    emoji: text("emoji").notNull().default(""),
  },
  (table) => [primaryKey({ columns: [table.panelId, table.roleId] })],
);

export const customMessage = pgTable(
  "custom_message",
  {
    id: uuid("id").primaryKey(),
    guildId: text("guild_id").notNull(),
    name: text("name").notNull(),
    trigger: text("trigger").notNull(),
    matchKind: text("match_kind").$type<"exact" | "contains" | "starts">().notNull().default("exact"),
    response: text("response").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    cooldownSeconds: integer("cooldown_seconds").notNull().default(10),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("custom_message_name_idx").on(table.guildId, table.name)],
);

export const rolePickDaily = pgTable(
  "role_pick_daily",
  {
    guildId: text("guild_id").notNull(),
    day: date("day", { mode: "string" }).notNull(),
    picks: integer("picks").notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.guildId, table.day] }), index("role_pick_daily_day_idx").on(table.day)],
);
