import { and, eq, lt, sql } from "drizzle-orm";

import type { Database } from "@/database/postgres/connection.ts";
import { memberXp, progressEvent, progressSettings, rewardBudget, xpHourly } from "@/database/postgres/schema/index.ts";
import { MAX_XP } from "@/domain/community/xp.ts";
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

  async forget(guildId: string, memberId: string): Promise<void> {
    await this.db.delete(xpHourly).where(and(eq(xpHourly.guildId, guildId), eq(xpHourly.memberId, memberId)));
    await this.db.delete(progressEvent).where(and(eq(progressEvent.guildId, guildId), eq(progressEvent.memberId, memberId)));
  }

  async purgeExpired(before: Date): Promise<number> {
    const hours = await this.db.delete(xpHourly).where(lt(xpHourly.hour, before)).returning({ guildId: xpHourly.guildId });
    const days = await this.db.delete(rewardBudget).where(lt(rewardBudget.day, before.toISOString().slice(0, 10))).returning({ guildId: rewardBudget.guildId });

    return hours.length + days.length;
  }
}
