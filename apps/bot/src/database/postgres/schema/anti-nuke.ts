import { bigserial, boolean, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

/** Doit rester identique à `migrations/0083_anti_nuke.sql` (les migrations font foi). */
export const antiNukeSettings = pgTable("anti_nuke_settings", {
  guildId: text("guild_id").primaryKey(),
  enabled: boolean("enabled").notNull().default(false),
  response: text("response").notNull().default("strip"),
  autoRestore: boolean("auto_restore").notNull().default(true),
  restoreChannels: boolean("restore_channels").notNull().default(true),
  restoreRoles: boolean("restore_roles").notNull().default(true),
  restoreBans: boolean("restore_bans").notNull().default(true),
  restoreServer: boolean("restore_server").notNull().default(false),
  limitChannels: integer("limit_channels").notNull().default(3),
  limitRoles: integer("limit_roles").notNull().default(3),
  limitMembers: integer("limit_members").notNull().default(5),
  limitWebhooks: integer("limit_webhooks").notNull().default(3),
  limitBots: integer("limit_bots").notNull().default(1),
  trustedIds: text("trusted_ids").array().notNull().default([]),
  missingPermissions: text("missing_permissions").array().notNull().default([]),
  attemptedAt: timestamp("attempted_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const antiNukeSnapshot = pgTable(
  "anti_nuke_snapshot",
  {
    id: uuid("id").primaryKey(),
    guildId: text("guild_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    takenAt: timestamp("taken_at", { withTimezone: true }).notNull(),
    hash: text("hash").notNull(),
    channelCount: integer("channel_count").notNull(),
    roleCount: integer("role_count").notNull(),
    data: jsonb("data").notNull(),
  },
  (table) => [index("anti_nuke_snapshot_guild_idx").on(table.guildId, table.createdAt)],
);

export const antiNukeSnapshotHolder = pgTable(
  "anti_nuke_snapshot_holder",
  {
    snapshotId: uuid("snapshot_id")
      .notNull()
      .references(() => antiNukeSnapshot.id, { onDelete: "cascade" }),
    guildId: text("guild_id").notNull(),
    roleId: text("role_id").notNull(),
    memberId: text("member_id").notNull(),
  },
  (table) => [primaryKey({ columns: [table.snapshotId, table.roleId, table.memberId] })],
);

export const antiNukeSnapshotOverwrite = pgTable(
  "anti_nuke_snapshot_overwrite",
  {
    snapshotId: uuid("snapshot_id")
      .notNull()
      .references(() => antiNukeSnapshot.id, { onDelete: "cascade" }),
    guildId: text("guild_id").notNull(),
    channelId: text("channel_id").notNull(),
    memberId: text("member_id").notNull(),
    allow: text("allow").notNull(),
    deny: text("deny").notNull(),
  },
  (table) => [primaryKey({ columns: [table.snapshotId, table.channelId, table.memberId] })],
);

export const antiNukeStaff = pgTable(
  "anti_nuke_staff",
  {
    guildId: text("guild_id").notNull(),
    memberId: text("member_id").notNull(),
    name: text("name").notNull(),
    bot: boolean("bot").notNull().default(false),
  },
  (table) => [primaryKey({ columns: [table.guildId, table.memberId] })],
);

export const antiNukeIncident = pgTable(
  "anti_nuke_incident",
  {
    id: uuid("id").primaryKey(),
    guildId: text("guild_id").notNull(),
    triggerKind: text("trigger_kind").notNull(),
    openedAt: timestamp("opened_at", { withTimezone: true }).notNull(),
    stoppedAt: timestamp("stopped_at", { withTimezone: true }).notNull(),
    lastEventAt: timestamp("last_event_at", { withTimezone: true }).notNull(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    snapshotId: uuid("snapshot_id"),
  },
  (table) => [index("anti_nuke_incident_guild_idx").on(table.guildId, table.openedAt)],
);

export const antiNukeIncidentActor = pgTable(
  "anti_nuke_incident_actor",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    incidentId: uuid("incident_id")
      .notNull()
      .references(() => antiNukeIncident.id, { onDelete: "cascade" }),
    guildId: text("guild_id").notNull(),
    actorId: text("actor_id"),
    name: text("name"),
    bot: boolean("bot").notNull().default(false),
    outcome: text("outcome").notNull(),
  },
  (table) => [index("anti_nuke_incident_actor_idx").on(table.incidentId)],
);

export const antiNukeIncidentItem = pgTable("anti_nuke_incident_item", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  incidentId: uuid("incident_id")
    .notNull()
    .references(() => antiNukeIncident.id, { onDelete: "cascade" }),
  guildId: text("guild_id").notNull(),
  kind: text("kind").notNull(),
  targetId: text("target_id").notNull(),
  memberId: text("member_id"),
  name: text("name"),
});

export const antiNukeIncidentLog = pgTable(
  "anti_nuke_incident_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    incidentId: uuid("incident_id")
      .notNull()
      .references(() => antiNukeIncident.id, { onDelete: "cascade" }),
    guildId: text("guild_id").notNull(),
    at: timestamp("at", { withTimezone: true }).notNull(),
    code: text("code").notNull(),
    data: jsonb("data").notNull().default({}),
  },
  (table) => [index("anti_nuke_incident_log_idx").on(table.incidentId, table.id)],
);

export const antiNukeRestore = pgTable(
  "anti_nuke_restore",
  {
    id: uuid("id").primaryKey(),
    guildId: text("guild_id").notNull(),
    incidentId: uuid("incident_id"),
    snapshotId: uuid("snapshot_id").notNull(),
    requestedBy: text("requested_by"),
    fullRestore: boolean("full_restore").notNull(),
    restoreChannels: boolean("restore_channels").notNull(),
    restoreRoles: boolean("restore_roles").notNull(),
    restoreBans: boolean("restore_bans").notNull(),
    restoreServer: boolean("restore_server").notNull(),
    status: text("status").notNull().default("pending"),
    cursor: text("cursor"),
    restoredChannels: integer("restored_channels").notNull().default(0),
    restoredRoles: integer("restored_roles").notNull().default(0),
    unbanned: integer("unbanned").notNull().default(0),
    failed: integer("failed").notNull().default(0),
    notBefore: timestamp("not_before", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (table) => [index("anti_nuke_restore_guild_idx").on(table.guildId, table.createdAt)],
);

export const antiNukeIdMap = pgTable(
  "anti_nuke_id_map",
  {
    guildId: text("guild_id").notNull(),
    oldId: text("old_id").notNull(),
    newId: text("new_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.guildId, table.oldId] })],
);

export const antiNukeCommand = pgTable("anti_nuke_command", {
  id: uuid("id").primaryKey().defaultRandom(),
  guildId: text("guild_id").notNull(),
  action: text("action").notNull(),
  requestedBy: text("requested_by").notNull(),
  requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
  status: text("status").notNull().default("pending"),
  processedAt: timestamp("processed_at", { withTimezone: true }),
  error: text("error"),
});
