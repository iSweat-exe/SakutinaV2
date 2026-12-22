import { and, asc, count, eq, gt, lt, sql } from "drizzle-orm";

import type { AutomodFilter, AutomodStore, CheckedCount, Offence, ScopeMode } from "@/domain/moderation/automod-store.ts";
import type { Database } from "../connection.ts";
import { automodDaily, automodFilter, automodOffence } from "../schema/index.ts";

const scopeOf = (value: string): ScopeMode => (value === "only" || value === "except" ? value : "all");

export class PostgresAutomodStore implements AutomodStore {
  constructor(private readonly db: Database) {}

  async listFilters(guildId: string): Promise<readonly AutomodFilter[]> {
    const rows = await this.db.select().from(automodFilter).where(eq(automodFilter.guildId, guildId)).orderBy(asc(automodFilter.id));

    return rows.map((row) => ({
      id: row.id,
      guildId: row.guildId,
      name: row.name,
      pattern: row.pattern,
      channelMode: scopeOf(row.channelMode),
      channelIds: row.channelIds,
      roleMode: scopeOf(row.roleMode),
      roleIds: row.roleIds,
      action: row.action === "delete" ? "delete" : "ladder",
      enabled: row.enabled,
      error: row.error,
    }));
  }

  async setFilterError(guildId: string, filterId: number, error: string | null): Promise<void> {
    await this.db
      .update(automodFilter)
      .set({ error })
      .where(and(eq(automodFilter.guildId, guildId), eq(automodFilter.id, filterId)));
  }

  async addOffence(offence: Offence): Promise<void> {
    await this.db.insert(automodOffence).values(offence);
  }

  async countLadderOffences(guildId: string, memberId: string, since: Date): Promise<number> {
    const [row] = await this.db
      .select({ total: count() })
      .from(automodOffence)
      .where(
        and(
          eq(automodOffence.guildId, guildId),
          eq(automodOffence.memberId, memberId),
          gt(automodOffence.createdAt, since),
          eq(automodOffence.ladder, true),
        ),
      );

    return Number(row?.total ?? 0);
  }

  async addChecked(counts: readonly CheckedCount[]): Promise<void> {
    if (counts.length === 0) return;

    await this.db
      .insert(automodDaily)
      .values(counts.map(({ guildId, day, count: checked }) => ({ guildId, day, checked })))
      .onConflictDoUpdate({
        target: [automodDaily.guildId, automodDaily.day],
        set: { checked: sql`${automodDaily.checked} + excluded.checked` },
      });
  }

  async purgeBefore(before: Date): Promise<number> {
    const offences = await this.db.delete(automodOffence).where(lt(automodOffence.createdAt, before)).returning({ id: automodOffence.id });
    const days = await this.db
      .delete(automodDaily)
      .where(lt(automodDaily.day, before.toISOString().slice(0, 10)))
      .returning({ day: automodDaily.day });

    return offences.length + days.length;
  }

  async forgetMember(guildId: string, memberId: string): Promise<void> {
    await this.db.delete(automodOffence).where(and(eq(automodOffence.guildId, guildId), eq(automodOffence.memberId, memberId)));
  }
}
