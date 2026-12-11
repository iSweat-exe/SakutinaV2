import { and, count, eq, gt, isNull, lt, notInArray, sql } from "drizzle-orm";

import type { Database } from "@/database/postgres/connection.ts";
import {
  achievementUnlock,
  botGuild,
  catalogEntry,
  communityContribution,
  communityQuest,
  memberJob,
  memberJobChoice,
  memberProfile,
  memberQuest,
  memberStat,
  memberXp,
  progressEvent,
  progressFeatures,
  progressSettings,
  rewardBudget,
  xpHourly,
} from "@/database/postgres/schema/index.ts";
import { MAX_XP } from "@/domain/community/xp.ts";
import type { CatalogEntry } from "@/domain/progress/catalog.ts";
import type { ProgressStore } from "@/domain/progress/progress-store.ts";
import {
  DEFAULT_PROGRESS_FEATURES,
  DEFAULT_PROGRESS_SETTINGS,
  type CommunityRow,
  type JobProgress,
  type JobState,
  type ProgressEventInput,
  type ProgressFeatures,
  type ProgressSettings,
  type QuestRow,
  type XpSource,
} from "@/domain/progress/progress-types.ts";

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

      await tx
        .update(memberXp)
        .set({ rewardedLevel: level })
        .where(and(eq(memberXp.guildId, guildId), eq(memberXp.memberId, memberId)));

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

  addStats(
    guildId: string,
    memberId: string,
    adds: Readonly<Record<string, number>>,
    bests: Readonly<Record<string, number>>,
  ): Promise<Readonly<Record<string, number>>> {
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

      const rows = await tx
        .select({ metric: memberStat.metric, value: memberStat.value })
        .from(memberStat)
        .where(and(eq(memberStat.guildId, guildId), eq(memberStat.memberId, memberId)));

      return Object.fromEntries(rows.map((row) => [row.metric, row.value]));
    });
  }

  async statsOf(guildId: string, memberId: string): Promise<Readonly<Record<string, number>>> {
    const rows = await this.db
      .select({ metric: memberStat.metric, value: memberStat.value })
      .from(memberStat)
      .where(and(eq(memberStat.guildId, guildId), eq(memberStat.memberId, memberId)));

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
    const [row] = await this.db
      .select({ channelId: progressFeatures.announceChannelId })
      .from(progressFeatures)
      .where(eq(progressFeatures.guildId, guildId));

    return row?.channelId ?? null;
  }

  async features(guildId: string): Promise<ProgressFeatures> {
    const [row] = await this.db.select().from(progressFeatures).where(eq(progressFeatures.guildId, guildId));

    return row
      ? {
          announceChannelId: row.announceChannelId,
          questsEnabled: row.questsEnabled,
          timezone: row.timezone,
          communityMintBp: row.communityMintBp,
          jobsEnabled: row.jobsEnabled,
          jobSwitchHours: row.jobSwitchHours,
        }
      : DEFAULT_PROGRESS_FEATURES;
  }

  async memberCount(guildId: string): Promise<number> {
    const [guild] = await this.db.select({ humans: botGuild.humanCount }).from(botGuild).where(eq(botGuild.guildId, guildId));

    if (guild?.humans != null) {
      return guild.humans;
    }

    const [row] = await this.db
      .select({ total: count() })
      .from(memberProfile)
      .where(and(eq(memberProfile.guildId, guildId), isNull(memberProfile.leftAt)));

    return row?.total ?? 0;
  }

  async questsOf(guildId: string, memberId: string, period: "daily" | "weekly", start: string): Promise<readonly QuestRow[]> {
    return this.db
      .select({ questId: memberQuest.questId, goal: memberQuest.goal, progress: memberQuest.progress, doneAt: memberQuest.doneAt })
      .from(memberQuest)
      .where(
        and(
          eq(memberQuest.guildId, guildId),
          eq(memberQuest.memberId, memberId),
          eq(memberQuest.period, period),
          eq(memberQuest.periodStart, start),
        ),
      );
  }

  async assignQuests(
    guildId: string,
    memberId: string,
    period: "daily" | "weekly",
    start: string,
    quests: ReadonlyArray<Readonly<{ questId: string; goal: number }>>,
  ): Promise<void> {
    if (quests.length === 0) {
      return;
    }

    await this.db
      .insert(memberQuest)
      .values(quests.map((quest) => ({ guildId, memberId, period, periodStart: start, questId: quest.questId, goal: quest.goal })))
      .onConflictDoNothing();
  }

  async advanceQuest(
    guildId: string,
    memberId: string,
    period: "daily" | "weekly",
    start: string,
    questId: string,
    delta: number,
    at: Date,
  ): Promise<Readonly<{ progress: number; goal: number; completed: boolean }> | null> {
    const [row] = await this.db
      .update(memberQuest)
      .set({
        progress: sql`least(${memberQuest.goal}, ${memberQuest.progress} + ${delta})`,
        doneAt: sql`CASE WHEN ${memberQuest.progress} + ${delta} >= ${memberQuest.goal} THEN ${at.toISOString()}::timestamptz ELSE NULL END`,
      })
      .where(
        and(
          eq(memberQuest.guildId, guildId),
          eq(memberQuest.memberId, memberId),
          eq(memberQuest.period, period),
          eq(memberQuest.periodStart, start),
          eq(memberQuest.questId, questId),
          isNull(memberQuest.doneAt),
        ),
      )
      .returning({ progress: memberQuest.progress, goal: memberQuest.goal, doneAt: memberQuest.doneAt });

    return row ? { progress: row.progress, goal: row.goal, completed: row.doneAt !== null } : null;
  }

  async communityQuest(guildId: string, week: string, create: Readonly<{ questId: string; goal: number }>): Promise<CommunityRow> {
    await this.db
      .insert(communityQuest)
      .values({ guildId, weekStart: week, questId: create.questId, goal: create.goal })
      .onConflictDoNothing();
    const [row] = await this.db
      .select()
      .from(communityQuest)
      .where(and(eq(communityQuest.guildId, guildId), eq(communityQuest.weekStart, week)));

    return { questId: row!.questId, goal: row!.goal, progress: row!.progress, doneAt: row!.doneAt, minted: row!.minted };
  }

  contribute(
    guildId: string,
    week: string,
    memberId: string,
    delta: number,
    at: Date,
  ): Promise<Readonly<{ row: CommunityRow; completed: boolean }>> {
    return this.db.transaction(async (tx) => {
      await tx
        .insert(communityContribution)
        .values({ guildId, weekStart: week, memberId, amount: delta })
        .onConflictDoUpdate({
          target: [communityContribution.guildId, communityContribution.weekStart, communityContribution.memberId],
          set: { amount: sql`${communityContribution.amount} + ${delta}` },
        });
      const [before] = await tx
        .update(communityQuest)
        .set({ progress: sql`${communityQuest.progress} + ${delta}` })
        .where(and(eq(communityQuest.guildId, guildId), eq(communityQuest.weekStart, week)))
        .returning();
      // L'appel qui atteint l'objectif est le seul à voir `done_at` encore vide : il le fixe, les autres ne paient rien.
      const [done] = await tx
        .update(communityQuest)
        .set({ doneAt: at })
        .where(
          and(
            eq(communityQuest.guildId, guildId),
            eq(communityQuest.weekStart, week),
            isNull(communityQuest.doneAt),
            sql`${communityQuest.progress} >= ${communityQuest.goal}`,
          ),
        )
        .returning();
      const row = done ?? before!;

      return {
        row: { questId: row.questId, goal: row.goal, progress: row.progress, doneAt: row.doneAt, minted: row.minted },
        completed: done !== undefined,
      };
    });
  }

  async contributors(guildId: string, week: string): Promise<ReadonlyArray<Readonly<{ memberId: string; amount: number }>>> {
    return this.db
      .select({ memberId: communityContribution.memberId, amount: communityContribution.amount })
      .from(communityContribution)
      .where(
        and(eq(communityContribution.guildId, guildId), eq(communityContribution.weekStart, week), gt(communityContribution.amount, 0)),
      );
  }

  async setCommunityMinted(guildId: string, week: string, minted: number): Promise<void> {
    await this.db
      .update(communityQuest)
      .set({ minted })
      .where(and(eq(communityQuest.guildId, guildId), eq(communityQuest.weekStart, week)));
  }

  async jobsOf(guildId: string, memberId: string): Promise<JobState> {
    const [choice] = await this.db
      .select()
      .from(memberJobChoice)
      .where(and(eq(memberJobChoice.guildId, guildId), eq(memberJobChoice.memberId, memberId)));
    const rows = await this.db
      .select()
      .from(memberJob)
      .where(and(eq(memberJob.guildId, guildId), eq(memberJob.memberId, memberId)));

    return {
      active: choice ? { jobId: choice.jobId, chosenAt: choice.chosenAt } : null,
      jobs: new Map<string, JobProgress>(rows.map((row) => [row.jobId, { level: row.level, progress: row.progress }])),
    };
  }

  async chooseJob(guildId: string, memberId: string, jobId: string, at: Date): Promise<void> {
    await this.db
      .insert(memberJobChoice)
      .values({ guildId, memberId, jobId, chosenAt: at })
      .onConflictDoUpdate({ target: [memberJobChoice.guildId, memberJobChoice.memberId], set: { jobId, chosenAt: at } });
  }

  async saveJob(
    guildId: string,
    memberId: string,
    jobId: string,
    expectedLevel: number,
    level: number,
    progress: number,
  ): Promise<boolean> {
    // La ligne naît au niveau 0 ; la mise à jour ne passe que si le niveau est encore celui qu'on a lu.
    await this.db.insert(memberJob).values({ guildId, memberId, jobId }).onConflictDoNothing();
    const rows = await this.db
      .update(memberJob)
      .set({ level, progress, updatedAt: sql`now()` })
      .where(
        and(
          eq(memberJob.guildId, guildId),
          eq(memberJob.memberId, memberId),
          eq(memberJob.jobId, jobId),
          eq(memberJob.level, expectedLevel),
        ),
      )
      .returning({ level: memberJob.level });

    return rows.length > 0;
  }

  async forget(guildId: string, memberId: string): Promise<void> {
    await this.db.delete(memberJob).where(and(eq(memberJob.guildId, guildId), eq(memberJob.memberId, memberId)));
    await this.db.delete(memberJobChoice).where(and(eq(memberJobChoice.guildId, guildId), eq(memberJobChoice.memberId, memberId)));
    await this.db.delete(memberQuest).where(and(eq(memberQuest.guildId, guildId), eq(memberQuest.memberId, memberId)));
    await this.db
      .delete(communityContribution)
      .where(and(eq(communityContribution.guildId, guildId), eq(communityContribution.memberId, memberId)));
    await this.db.delete(memberStat).where(and(eq(memberStat.guildId, guildId), eq(memberStat.memberId, memberId)));
    await this.db.delete(achievementUnlock).where(and(eq(achievementUnlock.guildId, guildId), eq(achievementUnlock.memberId, memberId)));
    await this.db.delete(xpHourly).where(and(eq(xpHourly.guildId, guildId), eq(xpHourly.memberId, memberId)));
    await this.db.delete(progressEvent).where(and(eq(progressEvent.guildId, guildId), eq(progressEvent.memberId, memberId)));
  }

  async purgeExpired(before: Date): Promise<number> {
    const hours = await this.db.delete(xpHourly).where(lt(xpHourly.hour, before)).returning({ guildId: xpHourly.guildId });
    // Quêtes solo : 30 jours ; quêtes communautaires : 12 semaines (l'historique du panneau en montre 8).
    const cutoff = before.toISOString().slice(0, 10);
    const old = await this.db.delete(memberQuest).where(lt(memberQuest.periodStart, cutoff)).returning({ guildId: memberQuest.guildId });
    const weeks = new Date(before.getTime() - 54 * 86_400_000).toISOString().slice(0, 10);
    await this.db.delete(communityContribution).where(lt(communityContribution.weekStart, weeks));
    await this.db.delete(communityQuest).where(lt(communityQuest.weekStart, weeks));
    const days = await this.db
      .delete(rewardBudget)
      .where(lt(rewardBudget.day, before.toISOString().slice(0, 10)))
      .returning({ guildId: rewardBudget.guildId });

    return hours.length + days.length + old.length;
  }
}
