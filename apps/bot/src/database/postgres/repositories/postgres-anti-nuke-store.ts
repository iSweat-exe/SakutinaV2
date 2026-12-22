import { and, asc, desc, eq, gt, inArray, isNull, lt, lte, sql, type SQL } from "drizzle-orm";

import type { Database } from "@/database/postgres/connection.ts";
import {
  antiNukeCommand,
  antiNukeIdMap,
  antiNukeIncident,
  antiNukeIncidentActor,
  antiNukeIncidentItem,
  antiNukeIncidentLog,
  antiNukeRestore,
  antiNukeSettings,
  antiNukeSnapshot,
  antiNukeSnapshotHolder,
  antiNukeSnapshotOverwrite,
  antiNukeStaff,
} from "@/database/postgres/schema/anti-nuke.ts";
import { INCIDENT_RETENTION_MS } from "@/domain/anti-nuke/anti-nuke-rules.ts";
import type { AntiNukeStore, IncidentPatch, RestorePatch } from "@/domain/anti-nuke/anti-nuke-store.ts";
import type {
  ActionKind,
  AntiNukeCommand,
  AntiNukeSettings,
  Incident,
  IncidentActor,
  IncidentLogEntry,
  NewSnapshot,
  NukeItem,
  ResponseMode,
  RestoreJob,
  Snapshot,
  SnapshotData,
  SnapshotHolder,
  SnapshotMemberOverwrite,
  StaffMember,
  StopOutcome,
  Trigger,
} from "@/domain/anti-nuke/anti-nuke-types.ts";
import { logger } from "@/shared/logger.ts";

/** Rows per statement, so that a large server does not build one enormous query. */
const CHUNK = 2_000;
const COMMAND_RETENTION_MS = 30 * 86_400_000;
const SNAPSHOT_RETENTION_MS = 30 * 86_400_000;

/** Lists the bot rewrites from Discord itself: remapping them would only collide with the next synchronisation. */
const MIRRORS = ["guild_channel", "guild_voice_channel", "guild_role", "guild_category"];

/** postgres-js returns an array of rows, PGlite an object `{ rows }`. */
function rowsOf<Row>(result: unknown): readonly Row[] {
  return (Array.isArray(result) ? result : (result as { rows: unknown[] }).rows) as Row[];
}

const chunks = <T>(list: readonly T[]): readonly (readonly T[])[] =>
  Array.from({ length: Math.ceil(list.length / CHUNK) }, (_, index) => list.slice(index * CHUNK, (index + 1) * CHUNK));

const toSettings = (row: typeof antiNukeSettings.$inferSelect): AntiNukeSettings => ({
  enabled: row.enabled,
  response: row.response as ResponseMode,
  autoRestore: row.autoRestore,
  parts: { channels: row.restoreChannels, roles: row.restoreRoles, bans: row.restoreBans, server: row.restoreServer },
  limits: {
    channels: row.limitChannels,
    roles: row.limitRoles,
    members: row.limitMembers,
    webhooks: row.limitWebhooks,
    bots: row.limitBots,
  },
  trustedIds: row.trustedIds,
});

const toSnapshot = (row: typeof antiNukeSnapshot.$inferSelect): Snapshot => ({ ...row, data: row.data as SnapshotData });

const toItem = (row: typeof antiNukeIncidentItem.$inferSelect): NukeItem => ({
  kind: row.kind as ActionKind,
  targetId: row.targetId,
  memberId: row.memberId,
  name: row.name,
});

const toRestore = (row: typeof antiNukeRestore.$inferSelect): RestoreJob => ({
  id: row.id,
  guildId: row.guildId,
  incidentId: row.incidentId,
  snapshotId: row.snapshotId,
  requestedBy: row.requestedBy,
  full: row.fullRestore,
  parts: { channels: row.restoreChannels, roles: row.restoreRoles, bans: row.restoreBans, server: row.restoreServer },
  status: row.status as RestoreJob["status"],
  cursor: row.cursor,
  restoredChannels: row.restoredChannels,
  restoredRoles: row.restoredRoles,
  unbanned: row.unbanned,
  failed: row.failed,
  notBefore: row.notBefore,
  createdAt: row.createdAt,
});

export class PostgresAntiNukeStore implements AntiNukeStore {
  constructor(private readonly db: Database) {}

  async settings(guildId: string): Promise<AntiNukeSettings | null> {
    const [row] = await this.db.select().from(antiNukeSettings).where(eq(antiNukeSettings.guildId, guildId)).limit(1);
    return row ? toSettings(row) : null;
  }

  async saveSettings(guildId: string, settings: AntiNukeSettings): Promise<void> {
    const values = {
      enabled: settings.enabled,
      response: settings.response,
      autoRestore: settings.autoRestore,
      restoreChannels: settings.parts.channels,
      restoreRoles: settings.parts.roles,
      restoreBans: settings.parts.bans,
      restoreServer: settings.parts.server,
      limitChannels: settings.limits.channels,
      limitRoles: settings.limits.roles,
      limitMembers: settings.limits.members,
      limitWebhooks: settings.limits.webhooks,
      limitBots: settings.limits.bots,
      trustedIds: [...settings.trustedIds],
      updatedAt: new Date(),
    };

    await this.db
      .insert(antiNukeSettings)
      .values({ guildId, ...values })
      .onConflictDoUpdate({ target: antiNukeSettings.guildId, set: values });
  }

  async dueGuilds(before: Date, limit: number, at: Date): Promise<readonly string[]> {
    const rows = rowsOf<{ guild_id: string }>(
      await this.db.execute(sql`
        UPDATE anti_nuke_settings SET attempted_at = ${at.toISOString()}::timestamptz
        WHERE guild_id IN (
          SELECT guild_id FROM anti_nuke_settings
          WHERE enabled AND (attempted_at IS NULL OR attempted_at < ${before.toISOString()}::timestamptz)
          ORDER BY attempted_at NULLS FIRST LIMIT ${limit}
        )
        RETURNING guild_id
      `),
    );

    return rows.map((row) => row.guild_id);
  }

  async setMissingPermissions(guildId: string, missing: readonly string[]): Promise<void> {
    await this.db
      .update(antiNukeSettings)
      .set({ missingPermissions: [...missing] })
      .where(eq(antiNukeSettings.guildId, guildId));
  }

  async latestSnapshot(guildId: string, before?: Date): Promise<Snapshot | null> {
    const [row] = await this.db
      .select()
      .from(antiNukeSnapshot)
      .where(and(eq(antiNukeSnapshot.guildId, guildId), before ? lt(antiNukeSnapshot.createdAt, before) : undefined))
      .orderBy(desc(antiNukeSnapshot.createdAt))
      .limit(1);

    return row ? toSnapshot(row) : null;
  }

  async findSnapshot(id: string): Promise<Snapshot | null> {
    const [row] = await this.db.select().from(antiNukeSnapshot).where(eq(antiNukeSnapshot.id, id)).limit(1);
    return row ? toSnapshot(row) : null;
  }

  async addSnapshot({ holders, memberOverwrites, ...snapshot }: NewSnapshot): Promise<void> {
    const { id: snapshotId, guildId } = snapshot;

    await this.db.transaction(async (tx) => {
      await tx.insert(antiNukeSnapshot).values({ ...snapshot, takenAt: snapshot.createdAt });

      for (const chunk of chunks(holders)) {
        await tx
          .insert(antiNukeSnapshotHolder)
          .values(chunk.map((holder) => ({ snapshotId, guildId, ...holder })))
          .onConflictDoNothing();
      }

      for (const chunk of chunks(memberOverwrites)) {
        await tx
          .insert(antiNukeSnapshotOverwrite)
          .values(chunk.map((overwrite) => ({ snapshotId, guildId, ...overwrite })))
          .onConflictDoNothing();
      }
    });
  }

  async touchSnapshot(id: string, at: Date): Promise<void> {
    await this.db.update(antiNukeSnapshot).set({ takenAt: at }).where(eq(antiNukeSnapshot.id, id));
  }

  async replaceStaff(guildId: string, staff: readonly StaffMember[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.delete(antiNukeStaff).where(eq(antiNukeStaff.guildId, guildId));

      for (const chunk of chunks(staff)) {
        await tx
          .insert(antiNukeStaff)
          .values(chunk.map((member) => ({ guildId, ...member })))
          .onConflictDoNothing();
      }
    });
  }

  async pruneSnapshots(guildId: string, keep: number): Promise<void> {
    await this.db.execute(sql`
      DELETE FROM anti_nuke_snapshot
      WHERE guild_id = ${guildId}
        AND id NOT IN (SELECT id FROM anti_nuke_snapshot WHERE guild_id = ${guildId} ORDER BY created_at DESC LIMIT ${keep})
        AND id NOT IN (
          SELECT snapshot_id FROM anti_nuke_incident
          WHERE guild_id = ${guildId} AND snapshot_id IS NOT NULL AND resolved_at IS NULL AND opened_at > now() - interval '7 days'
        )
        AND id NOT IN (SELECT snapshot_id FROM anti_nuke_restore WHERE guild_id = ${guildId} AND status IN ('pending', 'running'))
    `);
  }

  holders(snapshotId: string, after: SnapshotHolder | null, limit: number): Promise<readonly SnapshotHolder[]> {
    return this.db
      .select({ roleId: antiNukeSnapshotHolder.roleId, memberId: antiNukeSnapshotHolder.memberId })
      .from(antiNukeSnapshotHolder)
      .where(
        and(
          eq(antiNukeSnapshotHolder.snapshotId, snapshotId),
          after
            ? sql`(${antiNukeSnapshotHolder.roleId}, ${antiNukeSnapshotHolder.memberId}) > (${after.roleId}, ${after.memberId})`
            : undefined,
        ),
      )
      .orderBy(asc(antiNukeSnapshotHolder.roleId), asc(antiNukeSnapshotHolder.memberId))
      .limit(limit);
  }

  memberOverwrites(snapshotId: string, channelId: string): Promise<readonly SnapshotMemberOverwrite[]> {
    return this.db
      .select({
        channelId: antiNukeSnapshotOverwrite.channelId,
        memberId: antiNukeSnapshotOverwrite.memberId,
        allow: antiNukeSnapshotOverwrite.allow,
        deny: antiNukeSnapshotOverwrite.deny,
      })
      .from(antiNukeSnapshotOverwrite)
      .where(and(eq(antiNukeSnapshotOverwrite.snapshotId, snapshotId), eq(antiNukeSnapshotOverwrite.channelId, channelId)));
  }

  private async incidents(where: SQL | undefined, limit: number): Promise<readonly Incident[]> {
    const rows = await this.db.select().from(antiNukeIncident).where(where).orderBy(desc(antiNukeIncident.openedAt)).limit(limit);

    if (rows.length === 0) {
      return [];
    }

    const actors = await this.db
      .select()
      .from(antiNukeIncidentActor)
      .where(
        inArray(
          antiNukeIncidentActor.incidentId,
          rows.map((row) => row.id),
        ),
      )
      .orderBy(asc(antiNukeIncidentActor.id));

    return rows.map(({ triggerKind, ...row }) => ({
      ...row,
      trigger: triggerKind as Trigger,
      actors: actors
        .filter((actor) => actor.incidentId === row.id)
        .map((actor) => ({ actorId: actor.actorId, name: actor.name, bot: actor.bot, outcome: actor.outcome as StopOutcome })),
    }));
  }

  async openIncident(guildId: string): Promise<Incident | null> {
    const [incident] = await this.incidents(and(eq(antiNukeIncident.guildId, guildId), isNull(antiNukeIncident.closedAt)), 1);
    return incident ?? null;
  }

  async findIncident(id: string): Promise<Incident | null> {
    const [incident] = await this.incidents(eq(antiNukeIncident.id, id), 1);
    return incident ?? null;
  }

  async unresolvedIncident(guildId: string): Promise<Incident | null> {
    const [incident] = await this.incidents(and(eq(antiNukeIncident.guildId, guildId), isNull(antiNukeIncident.resolvedAt)), 1);
    return incident ?? null;
  }

  async createIncident({ trigger, ...incident }: Omit<Incident, "actors">): Promise<boolean> {
    const rows = await this.db
      .insert(antiNukeIncident)
      .values({ ...incident, triggerKind: trigger })
      .onConflictDoNothing()
      .returning({ id: antiNukeIncident.id });

    return rows.length > 0;
  }

  async updateIncident(id: string, patch: IncidentPatch): Promise<void> {
    await this.db.update(antiNukeIncident).set(patch).where(eq(antiNukeIncident.id, id));
  }

  async addActor(incidentId: string, guildId: string, actor: IncidentActor): Promise<void> {
    await this.db.insert(antiNukeIncidentActor).values({ incidentId, guildId, ...actor });
  }

  async addItems(incidentId: string, guildId: string, items: readonly NukeItem[]): Promise<void> {
    for (const chunk of chunks(items)) {
      await this.db
        .insert(antiNukeIncidentItem)
        .values(chunk.map(({ kind, targetId, memberId, name }) => ({ incidentId, guildId, kind, targetId, memberId, name })))
        .onConflictDoNothing();
    }
  }

  async items(incidentId: string): Promise<readonly NukeItem[]> {
    const rows = await this.db
      .select()
      .from(antiNukeIncidentItem)
      .where(eq(antiNukeIncidentItem.incidentId, incidentId))
      .orderBy(asc(antiNukeIncidentItem.id));

    return rows.map(toItem);
  }

  async unresolvedItems(guildId: string): Promise<readonly NukeItem[]> {
    const rows = await this.db
      .select({ item: antiNukeIncidentItem })
      .from(antiNukeIncidentItem)
      .innerJoin(antiNukeIncident, eq(antiNukeIncident.id, antiNukeIncidentItem.incidentId))
      .where(and(eq(antiNukeIncident.guildId, guildId), isNull(antiNukeIncident.resolvedAt)))
      .orderBy(asc(antiNukeIncidentItem.id));

    return rows.map((row) => toItem(row.item));
  }

  async appendLog(incidentId: string, entry: IncidentLogEntry): Promise<void> {
    await this.db.execute(sql`
      INSERT INTO anti_nuke_incident_log (incident_id, guild_id, at, code, data)
      SELECT id, guild_id, ${entry.at.toISOString()}::timestamptz, ${entry.code}, ${JSON.stringify(entry.data ?? {})}::jsonb
      FROM anti_nuke_incident WHERE id = ${incidentId}
    `);
  }

  async log(incidentId: string): Promise<readonly IncidentLogEntry[]> {
    const rows = await this.db
      .select()
      .from(antiNukeIncidentLog)
      .where(eq(antiNukeIncidentLog.incidentId, incidentId))
      .orderBy(asc(antiNukeIncidentLog.id));

    return rows.map((row) => ({ at: row.at, code: row.code as IncidentLogEntry["code"], data: row.data as IncidentLogEntry["data"] }));
  }

  quietIncidents(before: Date, limit: number): Promise<readonly Incident[]> {
    return this.incidents(and(isNull(antiNukeIncident.closedAt), lt(antiNukeIncident.lastEventAt, before)), limit);
  }

  async frozen(guildId: string, since: Date): Promise<boolean> {
    const rows = rowsOf<{ frozen: boolean }>(
      await this.db.execute(sql`
        SELECT EXISTS (
          SELECT 1 FROM anti_nuke_incident
          WHERE guild_id = ${guildId}
            AND (closed_at IS NULL OR (resolved_at IS NULL AND opened_at > ${since.toISOString()}::timestamptz))
        ) AS frozen
      `),
    );

    return rows[0]?.frozen === true;
  }

  async resolveIncidents(guildId: string, at: Date): Promise<void> {
    await this.db
      .update(antiNukeIncident)
      .set({ resolvedAt: at })
      .where(and(eq(antiNukeIncident.guildId, guildId), isNull(antiNukeIncident.resolvedAt)));
  }

  async isVictim(guildId: string, memberId: string, since: Date): Promise<boolean> {
    const rows = await this.db
      .select({ id: antiNukeIncidentItem.id })
      .from(antiNukeIncidentItem)
      .innerJoin(antiNukeIncident, eq(antiNukeIncident.id, antiNukeIncidentItem.incidentId))
      .where(
        and(
          eq(antiNukeIncidentItem.guildId, guildId),
          eq(antiNukeIncidentItem.memberId, memberId),
          eq(antiNukeIncidentItem.kind, "member_ban"),
          gt(antiNukeIncident.openedAt, since),
        ),
      )
      .limit(1);

    return rows.length > 0;
  }

  async addRestore({ full, parts, ...job }: RestoreJob): Promise<void> {
    await this.db.insert(antiNukeRestore).values({
      ...job,
      fullRestore: full,
      restoreChannels: parts.channels,
      restoreRoles: parts.roles,
      restoreBans: parts.bans,
      restoreServer: parts.server,
    });
  }

  async dueRestores(now: Date, limit: number): Promise<readonly RestoreJob[]> {
    const rows = await this.db
      .select()
      .from(antiNukeRestore)
      .where(and(inArray(antiNukeRestore.status, ["pending", "running"]), lte(antiNukeRestore.notBefore, now)))
      .orderBy(asc(antiNukeRestore.notBefore))
      .limit(limit);

    return rows.map(toRestore);
  }

  async hasUnfinishedRestore(guildId: string): Promise<boolean> {
    const rows = await this.db
      .select({ id: antiNukeRestore.id })
      .from(antiNukeRestore)
      .where(and(eq(antiNukeRestore.guildId, guildId), inArray(antiNukeRestore.status, ["pending", "running"])))
      .limit(1);

    return rows.length > 0;
  }

  async updateRestore(id: string, patch: RestorePatch): Promise<void> {
    await this.db.update(antiNukeRestore).set(patch).where(eq(antiNukeRestore.id, id));
  }

  async idMap(guildId: string): Promise<ReadonlyMap<string, string>> {
    const rows = await this.db.select().from(antiNukeIdMap).where(eq(antiNukeIdMap.guildId, guildId));
    return new Map(rows.map((row) => [row.oldId, row.newId]));
  }

  async mapId(guildId: string, oldId: string, newId: string): Promise<void> {
    await this.db
      .insert(antiNukeIdMap)
      .values({ guildId, oldId, newId })
      .onConflictDoUpdate({ target: [antiNukeIdMap.guildId, antiNukeIdMap.oldId], set: { newId } });
  }

  async remapReferences(guildId: string, oldId: string, newId: string): Promise<void> {
    // Read from the catalog so that a table added by a later migration is covered without touching this file.
    const columns = rowsOf<{ table_name: string; column_name: string; data_type: string }>(
      await this.db.execute(sql`
        SELECT c.table_name, c.column_name, c.data_type FROM information_schema.columns c
        WHERE c.table_schema = 'public'
          AND c.column_name ~ '(channel|role|category)'
          AND c.data_type IN ('text', 'ARRAY')
          AND c.table_name NOT LIKE 'anti\_nuke\_%'
          AND c.table_name NOT IN (${sql.join(
            MIRRORS.map((name) => sql`${name}`),
            sql`, `,
          )})
          AND EXISTS (
            SELECT 1 FROM information_schema.columns g
            WHERE g.table_schema = c.table_schema AND g.table_name = c.table_name AND g.column_name = 'guild_id'
          )
      `),
    );
    const statements = columns.map((column) => {
      const table = sql.identifier(column.table_name);
      const name = sql.identifier(column.column_name);

      return column.data_type === "ARRAY"
        ? sql`UPDATE ${table} SET ${name} = array_replace(${name}, ${oldId}, ${newId}) WHERE guild_id = ${guildId} AND ${oldId} = ANY (${name})`
        : sql`UPDATE ${table} SET ${name} = ${newId} WHERE guild_id = ${guildId} AND ${name} = ${oldId}`;
    });
    const quotedOld = `"${oldId}"`;

    statements.push(sql`
      UPDATE automation SET graph = replace(graph::text, ${quotedOld}, ${`"${newId}"`})::jsonb
      WHERE guild_id = ${guildId} AND strpos(graph::text, ${quotedOld}) > 0
    `);

    for (const statement of statements) {
      // One by one: a uniqueness conflict in one table must not leave the others pointing at a deleted id.
      await this.db.execute(statement).catch((error: unknown) => {
        logger.warn("Anti-nuke could not remap a reference", { guildId, error: error instanceof Error ? error.message : String(error) });
      });
    }
  }

  async pendingCommands(limit: number): Promise<readonly AntiNukeCommand[]> {
    const rows = await this.db
      .select()
      .from(antiNukeCommand)
      .where(eq(antiNukeCommand.status, "pending"))
      .orderBy(asc(antiNukeCommand.requestedAt))
      .limit(limit);

    return rows.map((row) => ({
      id: row.id,
      guildId: row.guildId,
      action: row.action as AntiNukeCommand["action"],
      requestedBy: row.requestedBy,
    }));
  }

  async finishCommand(id: string, status: "done" | "failed", at: Date, error?: string): Promise<void> {
    await this.db
      .update(antiNukeCommand)
      .set({ status, processedAt: at, error: error?.slice(0, 500) ?? null })
      .where(eq(antiNukeCommand.id, id));
  }

  async forget(guildId: string, memberId: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      for (const table of [antiNukeSnapshotHolder, antiNukeSnapshotOverwrite, antiNukeStaff, antiNukeIncidentItem]) {
        await tx.delete(table).where(and(eq(table.guildId, guildId), eq(table.memberId, memberId)));
      }

      await tx
        .update(antiNukeIncidentActor)
        .set({ actorId: null, name: null })
        .where(and(eq(antiNukeIncidentActor.guildId, guildId), eq(antiNukeIncidentActor.actorId, memberId)));
      await tx
        .update(antiNukeSettings)
        .set({ trustedIds: sql`array_remove(${antiNukeSettings.trustedIds}, ${memberId})` })
        .where(eq(antiNukeSettings.guildId, guildId));
      await tx
        .update(antiNukeRestore)
        .set({ requestedBy: null })
        .where(and(eq(antiNukeRestore.guildId, guildId), eq(antiNukeRestore.requestedBy, memberId)));
      await tx
        .update(antiNukeCommand)
        .set({ requestedBy: "erased" })
        .where(and(eq(antiNukeCommand.guildId, guildId), eq(antiNukeCommand.requestedBy, memberId)));
    });
  }

  async purge(now: Date): Promise<number> {
    const before = (age: number) => new Date(now.getTime() - age);
    const incidents = await this.db
      .delete(antiNukeIncident)
      .where(lt(antiNukeIncident.openedAt, before(INCIDENT_RETENTION_MS)))
      .returning({ id: antiNukeIncident.id });
    const restores = await this.db
      .delete(antiNukeRestore)
      .where(lt(antiNukeRestore.createdAt, before(INCIDENT_RETENTION_MS)))
      .returning({ id: antiNukeRestore.id });
    const commands = await this.db
      .delete(antiNukeCommand)
      .where(lt(antiNukeCommand.requestedAt, before(COMMAND_RETENTION_MS)))
      .returning({ id: antiNukeCommand.id });
    const snapshots = await this.db
      .delete(antiNukeSnapshot)
      .where(lt(antiNukeSnapshot.takenAt, before(SNAPSHOT_RETENTION_MS)))
      .returning({ id: antiNukeSnapshot.id });

    // A mapping only matters while a snapshot older than it can still name the deleted channel or role.
    await this.db.execute(sql`
      DELETE FROM anti_nuke_id_map m
      WHERE NOT EXISTS (SELECT 1 FROM anti_nuke_snapshot s WHERE s.guild_id = m.guild_id AND s.created_at < m.created_at)
    `);

    return incidents.length + restores.length + commands.length + snapshots.length;
  }
}
