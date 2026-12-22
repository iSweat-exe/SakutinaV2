import { boolean, index, integer, jsonb, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

/** Doit rester identique à `migrations/0077_verification.sql` (les migrations font foi). Un portail de vérification. */
export const verificationGate = pgTable(
  "verification_gate",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    guildId: text("guild_id").notNull(),
    channelId: text("channel_id").notNull(),
    messageId: text("message_id"),
    roleId: text("role_id").notNull(),
    title: text("title").notNull(),
    buttonLabel: text("button_label").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    status: text("status").notNull().default("posted"),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("verification_gate_guild_idx").on(table.guildId, table.createdAt)],
);

/** Lien à usage unique : seule l'empreinte du jeton est gardée. */
export const verificationLink = pgTable(
  "verification_link",
  {
    tokenHash: text("token_hash").primaryKey(),
    gateId: uuid("gate_id")
      .notNull()
      .references(() => verificationGate.id, { onDelete: "cascade" }),
    guildId: text("guild_id").notNull(),
    userId: text("user_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
  },
  (table) => [index("verification_link_user_idx").on(table.guildId, table.userId, table.createdAt)],
);

/** Une vérification réussie : IP et empreinte hachées (HMAC), jamais en clair. */
export const verificationRecord = pgTable(
  "verification_record",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    guildId: text("guild_id").notNull(),
    gateId: uuid("gate_id"),
    userId: text("user_id").notNull(),
    ipHash: text("ip_hash").notNull(),
    fingerprintHash: text("fingerprint_hash").notNull(),
    userAgent: text("user_agent").notNull(),
    country: text("country"),
    clientInfo: jsonb("client_info").notNull().default({}),
    proxy: boolean("proxy"),
    riskScore: integer("risk_score").notNull().default(0),
    riskReasons: jsonb("risk_reasons").notNull().default([]),
    roleGiven: boolean("role_given").notNull().default(false),
    verifiedAt: timestamp("verified_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("verification_record_guild_idx").on(table.guildId, table.verifiedAt.desc()),
    index("verification_record_recent_idx").on(table.verifiedAt.desc()),
    index("verification_record_ip_idx").on(table.ipHash, table.verifiedAt),
    index("verification_record_fingerprint_idx").on(table.fingerprintHash, table.verifiedAt),
    index("verification_record_user_idx").on(table.userId, table.verifiedAt),
  ],
);

/** Comportement prouvé d'un compte, détecté par le bot. */
export const riskSignal = pgTable(
  "risk_signal",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    guildId: text("guild_id").notNull(),
    userId: text("user_id").notNull(),
    kind: text("kind").notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedBy: text("revoked_by"),
  },
  (table) => [unique().on(table.guildId, table.userId, table.kind), index("risk_signal_user_idx").on(table.userId, table.occurredAt)],
);
