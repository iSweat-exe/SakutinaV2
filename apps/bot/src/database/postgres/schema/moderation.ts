import { index, integer, pgTable, serial, text, timestamp, uuid } from "drizzle-orm/pg-core";

/** Doit rester identique à `migrations/0006_moderation.sql` (les migrations font foi). */
export const moderationWarning = pgTable(
  "moderation_warning",
  {
    id: serial("id").primaryKey(),
    guildId: text("guild_id").notNull(),
    memberId: text("member_id").notNull(),
    moderatorId: text("moderator_id").notNull(),
    reason: text("reason").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("moderation_warning_member_idx").on(table.guildId, table.memberId, table.createdAt)],
);

/** Doit rester identique à `migrations/0012_moderation_panel.sql`. Un mute ou un bannissement et son état. */
export const moderationSanction = pgTable(
  "moderation_sanction",
  {
    id: serial("id").primaryKey(),
    guildId: text("guild_id").notNull(),
    memberId: text("member_id").notNull(),
    kind: text("kind").notNull(),
    /** `null` : posée dans Discord (auteur inconnu) ; `sakutina` : auto-modération. */
    moderatorId: text("moderator_id"),
    reason: text("reason").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedBy: text("revoked_by"),
    liftAttempts: integer("lift_attempts").notNull().default(0),
    liftAfter: timestamp("lift_after", { withTimezone: true }),
  },
  (table) => [index("moderation_sanction_member_idx").on(table.guildId, table.memberId, table.kind)],
);

/** Demande du panneau (« lever cette sanction », « bannir ce compte »), exécutée par le bot. Voir 0012 et 0019. */
export const moderationCommand = pgTable("moderation_command", {
  id: uuid("id").primaryKey().defaultRandom(),
  guildId: text("guild_id").notNull(),
  sanctionId: integer("sanction_id"),
  requestedBy: text("requested_by").notNull(),
  requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
  status: text("status").notNull().default("pending"),
  processedAt: timestamp("processed_at", { withTimezone: true }),
  error: text("error"),
  action: text("action").notNull().default("revoke"),
  memberId: text("member_id"),
  reason: text("reason"),
});

/** Matches `migrations/0085_temporary_moderation.sql`: a mute or a ban to apply later. */
export const moderationScheduled = pgTable(
  "moderation_scheduled",
  {
    id: serial("id").primaryKey(),
    guildId: text("guild_id").notNull(),
    memberId: text("member_id").notNull(),
    kind: text("kind").notNull(),
    reason: text("reason").notNull(),
    requestedBy: text("requested_by").notNull(),
    source: text("source").notNull(),
    deleteDays: integer("delete_days").notNull().default(0),
    requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    status: text("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    error: text("error"),
  },
  (table) => [index("moderation_scheduled_guild_idx").on(table.guildId, table.status, table.startsAt)],
);
