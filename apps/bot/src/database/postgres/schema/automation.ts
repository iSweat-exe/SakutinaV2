import { sql } from "drizzle-orm";
import { boolean, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

/** Doit rester identique à `migrations/0067_automations.sql` (les migrations font foi). */
export const automation = pgTable(
  "automation",
  {
    id: uuid("id").primaryKey(),
    guildId: text("guild_id").notNull(),
    name: text("name").notNull(),
    enabled: boolean("enabled").notNull().default(false),
    /** `member_join`, `message_keyword`, `member_role_added` ou `schedule` (aussi dans `graph`, pour l'index). */
    triggerKind: text("trigger_kind").notNull(),
    /** Graphe validé par la base (`automation_clean_graph`) : jamais écrit ailleurs que par `panel_set_automation`. */
    graph: jsonb("graph").notNull(),
    nodeCount: integer("node_count").notNull().default(0),
    scheduleMinutes: integer("schedule_minutes"),
    nextRunAt: timestamp("next_run_at", { withTimezone: true }),
    runCount: integer("run_count").notNull().default(0),
    lastRunAt: timestamp("last_run_at", { withTimezone: true }),
    createdBy: text("created_by").notNull(),
    updatedBy: text("updated_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("automation_name_idx").on(table.guildId, sql`lower(${table.name})`),
    index("automation_trigger_idx")
      .on(table.guildId, table.triggerKind)
      .where(sql`enabled`),
    index("automation_schedule_idx")
      .on(table.nextRunAt)
      .where(sql`enabled AND trigger_kind = 'schedule'`),
  ],
);

/** Exécution en attente d'un délai : seulement des identifiants et des nombres, jamais le contenu d'un message. */
export const automationRun = pgTable(
  "automation_run",
  {
    id: uuid("id").primaryKey(),
    guildId: text("guild_id").notNull(),
    automationId: uuid("automation_id")
      .notNull()
      .references(() => automation.id, { onDelete: "cascade" }),
    nodeId: text("node_id").notNull(),
    memberId: text("member_id"),
    context: jsonb("context").notNull(),
    depth: integer("depth").notNull().default(0),
    runAt: timestamp("run_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("automation_run_due_idx").on(table.runAt),
    index("automation_run_guild_idx").on(table.guildId, table.memberId),
    index("automation_run_automation_idx").on(table.automationId),
  ],
);
