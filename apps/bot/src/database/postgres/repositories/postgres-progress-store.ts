import { and, count, eq, isNull, lt, notInArray, sql } from "drizzle-orm";

import type { Database } from "@/database/postgres/connection.ts";
import { achievementUnlock, catalogEntry, memberProfile, memberStat, memberXp, progressEvent, progressFeatures, progressSettings, rewardBudget, xpHourly } from "@/database/postgres/schema/index.ts";
import { MAX_XP } from "@/domain/community/xp.ts";
import type { CatalogEntry } from "@/domain/progress/catalog.ts";
import type { ProgressStore } from "@/domain/progress/progress-store.ts";
import { DEFAULT_PROGRESS_SETTINGS, type ProgressEventInput, type ProgressSettings, type XpSource } from "@/domain/progress/progress-types.ts";

const toSettings = (row: typeof progressSettings.$inferSelect): ProgressSettings => ({
  enabled: row.enabled,
  messageXp: row.messageXp,
  messageCooldownSeconds: row.messageCooldownSeconds,
  voiceXp: row.voiceXp,
  reactionXp: row.reactionXp,
  decayPercent: row.decayPercent,
  dailyXpCap: row.dailyXpCap,
  levelRewardBp: row.levelRewardBp,
  levelRewardMin: row.levelRewardMin,
  levelRewardMax: row.levelRewardMax,
  rewardBudgetPermille: row.rewardBudgetPermille,
  announceLevelUp: row.announceLevelUp,
});

/** Progression sur PostgreSQL. Les réglages sont écrits par le panneau (`panel_set_progress`). */
export class PostgresProgressStore implements ProgressStore {
  constructor(private readonly db: Database) {}

  async settings(guildId: string): Promise<ProgressSettings> {
    const [row] = await this.db.select().from(progressSettings).where(eq(progressSettings.guildId, guildId));

    return row ? toSettings(row) : DEFAULT_PROGRESS_SETTINGS;
  }

  gainXp(guildId: string, memberId: string, amount: number, source: XpSource, at: Date): Promise<number> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(memberXp)
        .values({ guildId, memberId, xp: Math.min(amount, MAX_XP) })
        .onConflictDoUpdate({
          target: [memberXp.guildId, memberXp.memberId],
          set: { xp: sql`least(${memberXp.xp} + ${amount}, ${MAX_XP})`, updatedAt: sql`now()` },
        })
        .returning({ xp: memberXp.xp });
      const hour = new Date(Math.floor(at.getTime() / 3_600_000) * 3_600_000);

      await tx
        .insert(xpHourly)
        .values({ guildId, memberId, hour, source, xp: amount, gains: 1 })
        .onConflictDoUpdate({
          target: [xpHourly.guildId, xpHourly.memberId, xpHourly.hour, xpHourly.source],
          set: { xp: sql`${xpHourly.xp} + ${amount}`, gains: sql`${xpHourly.gains} + 1` },
        });

      return row?.xp ?? 0;
    });
  }

  claimLevels(guildId: string, memberId: string, level: number): Promise<number> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ rewarded: memberXp.rewardedLevel })
        .from(memberXp)
        .where(and(eq(memberXp.guildId, guildId), eq(memberXp.memberId, memberId)))
        .for("update");

      if (!row || row.rewarded >= level) {
        return level;
      }

      await tx.update(memberXp).set({ rewardedLevel: level }).where(and(eq(memberXp.guildId, guildId), eq(memberXp.memberId, memberId)));

      return row.rewarded;
    });
  }

  claimBudget(guildId: string, day: string, wanted: number, budgetIfNew: number): Promise<number> {
    return this.db.transaction(async (tx) => {
      await tx.insert(rewardBudget).values({ guildId, day, budget: budgetIfNew, paid: 0 }).onConflictDoNothing();
      const [row] = await tx
        .select()
        .from(rewardBudget)
        .where(and(eq(rewardBudget.guildId, guildId), eq(rewardBudget.day, day)))
        .for("update");
      const granted = Math.max(0, Math.min(wanted, (row?.budget ?? 0) - (row?.paid ?? 0)));

      if (granted > 0) {
        await tx
          .update(rewardBudget)
          .set({ paid: (row?.paid ?? 0) + granted })
          .where(and(eq(rewardBudget.guildId, guildId), eq(rewardBudget.day, day)));
      }

      return granted;
    });
  }

  async record(event: ProgressEventInput): Promise<void> {
    await this.db.insert(progressEvent).values({
      id: crypto.randomUUID(),
      guildId: event.guildId,
      memberId: event.memberId,
      kind: event.kind,
      ref: event.ref ?? null,
      xp: event.xp ?? 0,
      coins: event.coins ?? 0,
      detail: event.detail ?? {},
      occurredAt: event.at,
    });
  }

  addStats(guildId: string, memberId: string, adds: Readonly<Record<string, number>>, bests: Readonly<Record<string, number>>): Promise<Readonly<Record<string, number>>> {
    return this.db.transaction(async (tx) => {
      for (const [metric, delta] of Object.entries(adds)) {
        await tx
          .insert(memberStat)
          .values({ guildId, memberId, metric, value: delta })
          .onConflictDoUpdate({
            target: [memberStat.guildId, memberStat.memberId, memberStat.metric],
            set: { value: sql`${memberStat.value} + ${delta}`, updatedAt: sql`now()` },
          });
      }

      for (const [metric, value] of Object.entries(bests)) {
        await tx
          .insert(memberStat)
          .values({ guildId, memberId, metric, value })
          .onConflictDoUpdate({
            target: [memberStat.guildId, memberStat.memberId, memberStat.metric],
            set: { value: sql`greatest(${memberStat.value}, ${value})`, updatedAt: sql`now()` },
          });
      }

      const rows = await tx.select({ metric: memberStat.metric, value: memberStat.value }).from(memberStat).where(and(eq(memberStat.guildId, guildId), eq(memberStat.memberId, memberId)));

      return Object.fromEntries(rows.map((row) => [row.metric, row.value]));
    });
  }

  async statsOf(guildId: string, memberId: string): Promise<Readonly<Record<string, number>>> {
    const rows = await this.db.select({ metric: memberStat.metric, value: memberStat.value }).from(memberStat).where(and(eq(memberStat.guildId, guildId), eq(memberStat.memberId, memberId)));

    return Object.fromEntries(rows.map((row) => [row.metric, row.value]));
  }

  async unlock(guildId: string, memberId: string, achievementId: string, at: Date): Promise<boolean> {
    const rows = await this.db
      .insert(achievementUnlock)
      .values({ guildId, memberId, achievementId, unlockedAt: at })
      .onConflictDoNothing()
      .returning({ id: achievementUnlock.achievementId });

    return rows.length > 0;
  }

  async unlocksOf(guildId: string, memberId: string): Promise<ReadonlyMap<string, Date>> {
    const rows = await this.db
      .select({ id: achievementUnlock.achievementId, at: achievementUnlock.unlockedAt })
      .from(achievementUnlock)
      .where(and(eq(achievementUnlock.guildId, guildId), eq(achievementUnlock.memberId, memberId)));

    return new Map(rows.map((row) => [row.id, row.at]));
  }

  async unlockCounts(guildId: string): Promise<Readonly<{ members: number; counts: ReadonlyMap<string, number> }>> {
    const rows = await this.db
      .select({ id: achievementUnlock.achievementId, total: count() })
      .from(achievementUnlock)
      .where(eq(achievementUnlock.guildId, guildId))
      .groupBy(achievementUnlock.achievementId);
    const [members] = await this.db
      .select({ total: count() })
      .from(memberProfile)
      .where(and(eq(memberProfile.guildId, guildId), isNull(memberProfile.leftAt)));

    return { members: members?.total ?? 0, counts: new Map(rows.map((row) => [row.id, row.total])) };
  }

  async syncCatalog(entries: readonly CatalogEntry[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      for (const entry of entries) {
        await tx
          .insert(catalogEntry)
          .values({ kind: entry.kind, id: entry.id, sort: entry.sort, data: entry.data })
          .onConflictDoUpdate({ target: [catalogEntry.kind, catalogEntry.id], set: { sort: entry.sort, data: entry.data } });
      }

      for (const kind of new Set(entries.map((entry) => entry.kind))) {
        const ids = entries.filter((entry) => entry.kind === kind).map((entry) => entry.id);
        await tx.delete(catalogEntry).where(and(eq(catalogEntry.kind, kind), notInArray(catalogEntry.id, ids)));
      }
    });
  }

  async announceChannel(guildId: string): Promise<string | null> {
    const [row] = await this.db.select({ channelId: progressFeatures.announceChannelId }).from(progressFeatures).where(eq(progressFeatures.guildId, guildId));

    return row?.channelId ?? null;
  }

  async forget(guildId: string, memberId: string): Promise<void> {
    await this.db.delete(memberStat).where(and(eq(memberStat.guildId, guildId), eq(memberStat.memberId, memberId)));
    await this.db.delete(achievementUnlock).where(and(eq(achievementUnlock.guildId, guildId), eq(achievementUnlock.memberId, memberId)));
    await this.db.delete(xpHourly).where(and(eq(xpHourly.guildId, guildId), eq(xpHourly.memberId, memberId)));
    await this.db.delete(progressEvent).where(and(eq(progressEvent.guildId, guildId), eq(progressEvent.memberId, memberId)));
  }

  async purgeExpired(before: Date): Promise<number> {
    const hours = await this.db.delete(xpHourly).where(lt(xpHourly.hour, before)).returning({ guildId: xpHourly.guildId });
    const days = await this.db.delete(rewardBudget).where(lt(rewardBudget.day, before.toISOString().slice(0, 10))).returning({ guildId: rewardBudget.guildId });

    return hours.length + days.length;
  }
}
