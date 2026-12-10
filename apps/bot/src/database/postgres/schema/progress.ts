import { bigint, bigserial, boolean, date, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

/**
 * Progression : XP, niveaux, récompenses et chronologie des membres. Doit rester identique à
 * `migrations/0037_progression.sql` (les migrations font foi).
 */
export const progressSettings = pgTable("progress_settings", {
  guildId: text("guild_id").primaryKey(),
  enabled: boolean("enabled").notNull().default(false),
  messageXp: integer("message_xp").notNull().default(5),
  messageCooldownSeconds: integer("message_cooldown_seconds").notNull().default(60),
  voiceXp: integer("voice_xp").notNull().default(2),
  reactionXp: integer("reaction_xp").notNull().default(1),
  decayPercent: integer("decay_percent").notNull().default(3),
  dailyXpCap: integer("daily_xp_cap").notNull().default(600),
  levelRewardBp: integer("level_reward_bp").notNull().default(2),
  levelRewardMin: integer("level_reward_min").notNull().default(20),
  levelRewardMax: integer("level_reward_max").notNull().default(5000),
  rewardBudgetPermille: integer("reward_budget_permille").notNull().default(20),
  announceLevelUp: boolean("announce_level_up").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const xpHourly = pgTable(
  "xp_hourly",
  {
    guildId: text("guild_id").notNull(),
    memberId: text("member_id").notNull(),
    hour: timestamp("hour", { withTimezone: true }).notNull(),
    source: text("source").notNull(),
    xp: integer("xp").notNull().default(0),
    gains: integer("gains").notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.guildId, table.memberId, table.hour, table.source] }), index("xp_hourly_hour_idx").on(table.hour)],
);

export const rewardBudget = pgTable(
  "reward_budget",
  {
    guildId: text("guild_id").notNull(),
    day: date("day").notNull(),
    budget: bigint("budget", { mode: "number" }).notNull(),
    paid: bigint("paid", { mode: "number" }).notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.guildId, table.day] })],
);

export const progressEvent = pgTable(
  "progress_event",
  {
    seq: bigserial("seq", { mode: "number" }).notNull(),
    id: uuid("id").primaryKey(),
    guildId: text("guild_id").notNull(),
    memberId: text("member_id").notNull(),
    kind: text("kind").notNull(),
    ref: text("ref"),
    xp: integer("xp").notNull().default(0),
    coins: bigint("coins", { mode: "number" }).notNull().default(0),
    detail: jsonb("detail").notNull().default({}),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("progress_event_member_idx").on(table.guildId, table.memberId, table.occurredAt.desc())],
);

/** Compteurs de jeu d'un membre (messages, minutes de vocal, parties…) et meilleurs scores. Doit rester identique à `0038_achievements.sql`. */
export const memberStat = pgTable(
  "member_stat",
  {
    guildId: text("guild_id").notNull(),
    memberId: text("member_id").notNull(),
    metric: text("metric").notNull(),
    value: bigint("value", { mode: "number" }).notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.guildId, table.memberId, table.metric] })],
);

/** Le catalogue (succès, quêtes, métiers) que le bot écrit à chaque démarrage depuis son code. */
export const catalogEntry = pgTable(
  "catalog_entry",
  {
    kind: text("kind").notNull(),
    id: text("id").notNull(),
    sort: integer("sort").notNull().default(0),
    data: jsonb("data").notNull().default({}),
  },
  (table) => [primaryKey({ columns: [table.kind, table.id] })],
);

export const achievementUnlock = pgTable(
  "achievement_unlock",
  {
    guildId: text("guild_id").notNull(),
    memberId: text("member_id").notNull(),
    achievementId: text("achievement_id").notNull(),
    unlockedAt: timestamp("unlocked_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.guildId, table.memberId, table.achievementId] }), index("achievement_unlock_id_idx").on(table.guildId, table.achievementId)],
);

/** Réglages communs de la progression (salon des annonces…). */
export const progressFeatures = pgTable("progress_features", {
  guildId: text("guild_id").primaryKey(),
  announceChannelId: text("announce_channel_id"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
