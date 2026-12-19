import { and, eq, inArray, lt, sql } from "drizzle-orm";

import type { Database } from "@/database/postgres/connection.ts";
import { automation, automationRun } from "@/database/postgres/schema/index.ts";
import { parseFields, parseGraph } from "@/domain/automation/automation-graph.ts";
import type { AutomationStore } from "@/domain/automation/automation-store.ts";
import type { Automation, PendingRun } from "@/domain/automation/automation-types.ts";

const toAutomation = (row: Pick<typeof automation.$inferSelect, "id" | "guildId" | "name" | "graph">): Automation | null => {
  const graph = parseGraph(row.graph);

  return graph ? { id: row.id, guildId: row.guildId, name: row.name, graph } : null;
};

const present = (value: Automation | null): value is Automation => value !== null;

function toRun(row: typeof automationRun.$inferSelect): PendingRun {
  const context = typeof row.context === "object" && row.context !== null && !Array.isArray(row.context) ? row.context : {};
  const channelId = "channel_id" in context && typeof context.channel_id === "string" ? context.channel_id : null;
  const fields = "fields" in context ? parseFields(context.fields) : {};

  return {
    id: row.id,
    guildId: row.guildId,
    automationId: row.automationId,
    nodeId: row.nodeId,
    memberId: row.memberId,
    channelId,
    fields,
    depth: row.depth,
    runAt: row.runAt,
  };
}

/** Automatisations sur PostgreSQL. Le graphe est écrit par le panneau (`panel_set_automation`) ; le bot ne l'écrit jamais. */
export class PostgresAutomationStore implements AutomationStore {
  constructor(private readonly db: Database) {}

  async enabledFor(guildId: string, kind: string): Promise<readonly Automation[]> {
    const rows = await this.db
      .select({ id: automation.id, guildId: automation.guildId, name: automation.name, graph: automation.graph })
      .from(automation)
      .where(and(eq(automation.guildId, guildId), eq(automation.triggerKind, kind), eq(automation.enabled, true)))
      .limit(25);

    return rows.map(toAutomation).filter(present);
  }

  async enabledById(ids: readonly string[]): Promise<readonly Automation[]> {
    if (ids.length === 0) {
      return [];
    }

    const rows = await this.db
      .select({ id: automation.id, guildId: automation.guildId, name: automation.name, graph: automation.graph })
      .from(automation)
      .where(and(inArray(automation.id, [...ids]), eq(automation.enabled, true)));

    return rows.map(toAutomation).filter(present);
  }

  async claimDueSchedules(now: Date, limit: number): Promise<readonly Automation[]> {
    // `SKIP LOCKED` lets two processes share the work without ever taking the same row; the next date is set in the same statement.
    const result = await this.db.execute(sql`
      UPDATE automation SET next_run_at = ${now.toISOString()}::timestamptz + make_interval(mins => schedule_minutes)
      WHERE id IN (
        SELECT id FROM automation
        WHERE enabled AND trigger_kind = 'schedule' AND next_run_at <= ${now.toISOString()}::timestamptz
        ORDER BY next_run_at LIMIT ${limit} FOR UPDATE SKIP LOCKED
      )
      RETURNING id, guild_id, name, graph
    `);
    const rows = (Array.isArray(result) ? result : (result as unknown as { rows: unknown[] }).rows) as {
      id: string;
      guild_id: string;
      name: string;
      graph: unknown;
    }[];

    return rows.map((row) => toAutomation({ id: row.id, guildId: row.guild_id, name: row.name, graph: row.graph })).filter(present);
  }

  async addRun(run: PendingRun, cap: number): Promise<boolean> {
    const context = JSON.stringify({ channel_id: run.channelId, fields: run.fields });
    const result = await this.db.execute(sql`
      INSERT INTO automation_run (id, guild_id, automation_id, node_id, member_id, context, depth, run_at)
      SELECT ${run.id}::uuid, ${run.guildId}::text, ${run.automationId}::uuid, ${run.nodeId}::text, ${run.memberId}::text, ${context}::jsonb,
        ${run.depth}::integer,
        ${run.runAt.toISOString()}::timestamptz
      WHERE (SELECT count(*) FROM automation_run WHERE guild_id = ${run.guildId}) < ${cap}
        AND EXISTS (SELECT 1 FROM automation WHERE id = ${run.automationId}::uuid AND enabled)
      RETURNING id
    `);
    const rows = (Array.isArray(result) ? result : (result as unknown as { rows: unknown[] }).rows) as unknown[];

    return rows.length > 0;
  }

  async claimDueRuns(now: Date, limit: number): Promise<readonly PendingRun[]> {
    const result = await this.db.execute(sql`
      DELETE FROM automation_run
      WHERE id IN (
        SELECT id FROM automation_run WHERE run_at <= ${now.toISOString()}::timestamptz
        ORDER BY run_at LIMIT ${limit} FOR UPDATE SKIP LOCKED
      )
      RETURNING id, guild_id, automation_id, node_id, member_id, context, depth, run_at, created_at
    `);
    const rows = (Array.isArray(result) ? result : (result as unknown as { rows: unknown[] }).rows) as {
      id: string;
      guild_id: string;
      automation_id: string;
      node_id: string;
      member_id: string | null;
      context: unknown;
      depth: number;
      run_at: string | Date;
      created_at: string | Date;
    }[];

    return rows.map((row) =>
      toRun({
        id: row.id,
        guildId: row.guild_id,
        automationId: row.automation_id,
        nodeId: row.node_id,
        memberId: row.member_id,
        context: row.context,
        depth: row.depth,
        runAt: new Date(row.run_at),
        createdAt: new Date(row.created_at),
      }),
    );
  }

  async addStats(entries: readonly Readonly<{ id: string; runs: number; at: Date }>[]): Promise<void> {
    if (entries.length === 0) {
      return;
    }

    const payload = JSON.stringify(entries.map((entry) => ({ id: entry.id, runs: entry.runs, at: entry.at.toISOString() })));

    await this.db.execute(sql`
      UPDATE automation a SET run_count = a.run_count + s.runs, last_run_at = s.at
      FROM jsonb_to_recordset(${payload}::jsonb) AS s (id uuid, runs integer, at timestamptz)
      WHERE a.id = s.id
    `);
  }

  async forgetMember(guildId: string, memberId: string): Promise<number> {
    const deleted = await this.db
      .delete(automationRun)
      .where(and(eq(automationRun.guildId, guildId), eq(automationRun.memberId, memberId)))
      .returning({ id: automationRun.id });

    return deleted.length;
  }

  async purgeRuns(before: Date): Promise<number> {
    const deleted = await this.db.delete(automationRun).where(lt(automationRun.runAt, before)).returning({ id: automationRun.id });

    return deleted.length;
  }
}
