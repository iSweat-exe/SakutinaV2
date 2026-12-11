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
  (table) => [
    primaryKey({ columns: [table.guildId, table.memberId, table.hour, table.source] }),
    index("xp_hourly_hour_idx").on(table.hour),
  ],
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
  (table) => [
    primaryKey({ columns: [table.guildId, table.memberId, table.achievementId] }),
    index("achievement_unlock_id_idx").on(table.guildId, table.achievementId),
  ],
);

/** Réglages communs de la progression (salon des annonces…). */
export const progressFeatures = pgTable("progress_features", {
  guildId: text("guild_id").primaryKey(),
  announceChannelId: text("announce_channel_id"),
  questsEnabled: boolean("quests_enabled").notNull().default(false),
  timezone: text("timezone").notNull().default("Europe/Paris"),
  communityMintBp: integer("community_mint_bp").notNull().default(20),
  jobsEnabled: boolean("jobs_enabled").notNull().default(false),
  jobSwitchHours: integer("job_switch_hours").notNull().default(72),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Le niveau et l'avancement d'un membre dans un métier (migration `0040_jobs.sql`) : gardés par métier. */
export const memberJob = pgTable(
  "member_job",
  {
    guildId: text("guild_id").notNull(),
    memberId: text("member_id").notNull(),
    jobId: text("job_id").notNull(),
    level: integer("level").notNull().default(0),
    progress: bigint("progress", { mode: "number" }).notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.guildId, table.memberId, table.jobId] })],
);

/** Le métier que le membre exerce, et depuis quand. */
export const memberJobChoice = pgTable(
  "member_job_choice",
  {
    guildId: text("guild_id").notNull(),
    memberId: text("member_id").notNull(),
    jobId: text("job_id").notNull(),
    chosenAt: timestamp("chosen_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.guildId, table.memberId] })],
);

/** Quêtes solo d'un membre pour un jour ou une semaine (migration `0039_quests.sql`). */
export const memberQuest = pgTable(
  "member_quest",
  {
    guildId: text("guild_id").notNull(),
    memberId: text("member_id").notNull(),
    period: text("period").notNull(),
    periodStart: date("period_start", { mode: "string" }).notNull(),
    questId: text("quest_id").notNull(),
    goal: bigint("goal", { mode: "number" }).notNull(),
    progress: bigint("progress", { mode: "number" }).notNull().default(0),
    doneAt: timestamp("done_at", { withTimezone: true }),
  },
  (table) => [
    primaryKey({ columns: [table.guildId, table.memberId, table.period, table.periodStart, table.questId] }),
    index("member_quest_start_idx").on(table.periodStart),
  ],
);

/** La quête communautaire d'une semaine : une par serveur. */
export const communityQuest = pgTable(
  "community_quest",
  {
    guildId: text("guild_id").notNull(),
    weekStart: date("week_start", { mode: "string" }).notNull(),
    questId: text("quest_id").notNull(),
    goal: bigint("goal", { mode: "number" }).notNull(),
    progress: bigint("progress", { mode: "number" }).notNull().default(0),
    doneAt: timestamp("done_at", { withTimezone: true }),
    minted: bigint("minted", { mode: "number" }).notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.guildId, table.weekStart] })],
);

/** Ce que chaque membre a apporté à la quête communautaire de la semaine (un nombre, jamais un message). */
export const communityContribution = pgTable(
  "community_contribution",
  {
    guildId: text("guild_id").notNull(),
    weekStart: date("week_start", { mode: "string" }).notNull(),
    memberId: text("member_id").notNull(),
    amount: bigint("amount", { mode: "number" }).notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.guildId, table.weekStart, table.memberId] })],
);
