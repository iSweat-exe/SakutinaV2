import { and, count, eq, gt, inArray, isNull, lt, notInArray, sql } from "drizzle-orm";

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

/** Lignes rendues par `db.execute` : postgres-js renvoie un tableau, PGlite un objet `{ rows }`. */
function rowsOf<Row>(result: unknown): Row[] {
  return (Array.isArray(result) ? result : (result as { rows: Row[] }).rows) as Row[];
}

/** Lots d'écriture : assez petits pour rester sous la limite de paramètres de PostgreSQL. */
const WRITE_CHUNK = 500;

/** One row per key: a single multi-row upsert cannot touch the same row twice, so repeated keys are summed first. */
function summed<Item extends { delta: number }>(items: readonly Item[], key: (item: Item) => string): Item[] {
  const merged = new Map<string, Item>();

  for (const item of items) {
    const known = merged.get(key(item));
    merged.set(key(item), known ? { ...known, delta: known.delta + item.delta } : item);
  }

  return [...merged.values()];
}

function chunked<Item>(items: readonly Item[]): Item[][] {
  const chunks: Item[][] = [];

  for (let index = 0; index < items.length; index += WRITE_CHUNK) {
    chunks.push(items.slice(index, index + WRITE_CHUNK));
  }

  return chunks;
}

/** Progression sur PostgreSQL. Les réglages sont écrits par le panneau (`panel_set_progress`). */
export class PostgresProgressStore implements ProgressStore {
  constructor(private readonly db: Database) {}

  async settings(guildId: string): Promise<ProgressSettings> {
    const [row] = await this.db.select().from(progressSettings).where(eq(progressSettings.guildId, guildId));

    return row ? toSettings(row) : DEFAULT_PROGRESS_SETTINGS;
  }

  async gainXp(
    guildId: string,
    memberId: string,
    amount: number,
    source: XpSource,
    at: Date,
  ): Promise<Readonly<{ total: number; rewardedLevel: number }>> {
    const hour = new Date(Math.floor(at.getTime() / 3_600_000) * 3_600_000);
    // Une seule instruction : le décompte de l'heure et le total s'écrivent ensemble, en un aller-retour.
    const hourly = this.db.$with("hourly").as(
      this.db
        .insert(xpHourly)
        .values({ guildId, memberId, hour, source, xp: amount, gains: 1 })
        .onConflictDoUpdate({
          target: [xpHourly.guildId, xpHourly.memberId, xpHourly.hour, xpHourly.source],
          set: { xp: sql`${xpHourly.xp} + ${amount}`, gains: sql`${xpHourly.gains} + 1` },
        })
        .returning({ memberId: xpHourly.memberId }),
    );
    const [row] = await this.db
      .with(hourly)
      .insert(memberXp)
      .values({ guildId, memberId, xp: Math.min(amount, MAX_XP) })
      .onConflictDoUpdate({
        target: [memberXp.guildId, memberXp.memberId],
        set: { xp: sql`least(${memberXp.xp} + ${amount}, ${MAX_XP})`, updatedAt: sql`now()` },
      })
      .returning({ xp: memberXp.xp, rewardedLevel: memberXp.rewardedLevel });

    return { total: row?.xp ?? 0, rewardedLevel: row?.rewardedLevel ?? 0 };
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

  addStatsMany(
    guildId: string,
    rows: ReadonlyArray<Readonly<{ memberId: string; adds: Readonly<Record<string, number>>; bests: Readonly<Record<string, number>> }>>,
  ): Promise<ReadonlyMap<string, Readonly<Record<string, number>>>> {
    const additions = summed(
      rows.flatMap((row) => Object.entries(row.adds).map(([metric, delta]) => ({ memberId: row.memberId, metric, delta }))),
      (item) => `${item.memberId}:${item.metric}`,
    ).map(({ memberId, metric, delta }) => ({ guildId, memberId, metric, value: delta }));
    const best = new Map<string, { memberId: string; metric: string; value: number }>();

    for (const row of rows) {
      for (const [metric, value] of Object.entries(row.bests)) {
        const key = `${row.memberId}:${metric}`;
        best.set(key, { memberId: row.memberId, metric, value: Math.max(best.get(key)?.value ?? value, value) });
      }
    }

    const records = [...best.values()].map((entry) => ({ guildId, ...entry }));
    const target = [memberStat.guildId, memberStat.memberId, memberStat.metric];

    return this.db.transaction(async (tx) => {
      // Les écritures n'ont aucune dépendance entre elles : elles partent ensemble, sans attendre chaque réponse.
      await Promise.all([
        ...chunked(additions).map((chunk) =>
          tx
            .insert(memberStat)
            .values(chunk)
            .onConflictDoUpdate({ target, set: { value: sql`${memberStat.value} + excluded.value`, updatedAt: sql`now()` } }),
        ),
        ...chunked(records).map((chunk) =>
          tx
            .insert(memberStat)
            .values(chunk)
            .onConflictDoUpdate({ target, set: { value: sql`greatest(${memberStat.value}, excluded.value)`, updatedAt: sql`now()` } }),
        ),
      ]);

      const result = new Map<string, Record<string, number>>(rows.map((row) => [row.memberId, {}]));

      for (const ids of chunked(rows.map((row) => row.memberId))) {
        const stored = await tx
          .select({ memberId: memberStat.memberId, metric: memberStat.metric, value: memberStat.value })
          .from(memberStat)
          .where(and(eq(memberStat.guildId, guildId), inArray(memberStat.memberId, ids)));

        for (const stat of stored) {
          const mine = result.get(stat.memberId);

          if (mine) {
            mine[stat.metric] = stat.value;
          }
        }
      }

      return result;
    });
  }

  async unlocksOfMany(guildId: string, memberIds: readonly string[]): Promise<ReadonlyMap<string, ReadonlyMap<string, Date>>> {
    const result = new Map<string, Map<string, Date>>(memberIds.map((memberId) => [memberId, new Map()]));

    for (const ids of chunked(memberIds)) {
      const rows = await this.db
        .select({ memberId: achievementUnlock.memberId, id: achievementUnlock.achievementId, at: achievementUnlock.unlockedAt })
        .from(achievementUnlock)
        .where(and(eq(achievementUnlock.guildId, guildId), inArray(achievementUnlock.memberId, ids)));

      for (const row of rows) {
        result.get(row.memberId)?.set(row.id, row.at);
      }
    }

    return result;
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

  async assignQuestsMany(
    guildId: string,
    period: "daily" | "weekly",
    start: string,
    rows: ReadonlyArray<Readonly<{ memberId: string; quests: ReadonlyArray<Readonly<{ questId: string; goal: number }>> }>>,
  ): Promise<void> {
    const values = rows.flatMap((row) =>
      row.quests.map((quest) => ({
        guildId,
        memberId: row.memberId,
        period,
        periodStart: start,
        questId: quest.questId,
        goal: quest.goal,
      })),
    );

    await Promise.all(chunked(values).map((chunk) => this.db.insert(memberQuest).values(chunk).onConflictDoNothing()));
  }

  async advanceQuestsMany(
    guildId: string,
    period: "daily" | "weekly",
    start: string,
    steps: ReadonlyArray<Readonly<{ memberId: string; questId: string; delta: number }>>,
    at: Date,
  ): Promise<ReadonlyArray<Readonly<{ memberId: string; questId: string }>>> {
    const completed: { memberId: string; questId: string }[] = [];

    for (const chunk of chunked(summed(steps, (step) => `${step.memberId}:${step.questId}`))) {
      const values = sql.join(
        chunk.map((step) => sql`(${step.memberId}::text, ${step.questId}::text, ${step.delta}::int)`),
        sql`, `,
      );
      const result = await this.db.execute(sql`
        UPDATE member_quest AS q
        SET progress = least(q.goal, q.progress + v.delta),
            done_at = CASE WHEN q.progress + v.delta >= q.goal THEN ${at.toISOString()}::timestamptz ELSE NULL END
        FROM (VALUES ${values}) AS v(member_id, quest_id, delta)
        WHERE q.guild_id = ${guildId} AND q.period = ${period} AND q.period_start = ${start}::date
          AND q.member_id = v.member_id AND q.quest_id = v.quest_id AND q.done_at IS NULL
        RETURNING q.member_id AS "memberId", q.quest_id AS "questId", q.done_at AS "doneAt"`);

      for (const row of rowsOf<{ memberId: string; questId: string; doneAt: unknown }>(result)) {
        if (row.doneAt !== null) {
          completed.push({ memberId: row.memberId, questId: row.questId });
        }
      }
    }

    return completed;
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

  contributeMany(
    guildId: string,
    week: string,
    entries: ReadonlyArray<Readonly<{ memberId: string; delta: number }>>,
    at: Date,
  ): Promise<Readonly<{ row: CommunityRow; completed: boolean }>> {
    const total = entries.reduce((sum, entry) => sum + entry.delta, 0);
    const merged = summed(entries, (entry) => entry.memberId);

    return this.db.transaction(async (tx) => {
      const [before] = await Promise.all([
        tx
          .update(communityQuest)
          .set({ progress: sql`${communityQuest.progress} + ${total}` })
          .where(and(eq(communityQuest.guildId, guildId), eq(communityQuest.weekStart, week)))
          .returning(),
        ...chunked(merged).map((chunk) =>
          tx
            .insert(communityContribution)
            .values(chunk.map((entry) => ({ guildId, weekStart: week, memberId: entry.memberId, amount: entry.delta })))
            .onConflictDoUpdate({
              target: [communityContribution.guildId, communityContribution.weekStart, communityContribution.memberId],
              set: { amount: sql`${communityContribution.amount} + excluded.amount` },
            }),
        ),
      ]);
      // Comme `contribute` : seul l'appel qui voit `done_at` encore vide et l'objectif atteint le fixe.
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
      const row = done ?? before[0]!;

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

  async jobsOfMany(guildId: string, memberIds: readonly string[]): Promise<ReadonlyMap<string, JobState>> {
    const active = new Map<string, { jobId: string; chosenAt: Date }>();
    const levels = new Map<string, Map<string, JobProgress>>(memberIds.map((memberId) => [memberId, new Map()]));

    for (const ids of chunked(memberIds)) {
      const [choices, rows] = await Promise.all([
        this.db
          .select()
          .from(memberJobChoice)
          .where(and(eq(memberJobChoice.guildId, guildId), inArray(memberJobChoice.memberId, ids))),
        this.db
          .select()
          .from(memberJob)
          .where(and(eq(memberJob.guildId, guildId), inArray(memberJob.memberId, ids))),
      ]);

      for (const choice of choices) {
        active.set(choice.memberId, { jobId: choice.jobId, chosenAt: choice.chosenAt });
      }

      for (const row of rows) {
        levels.get(row.memberId)?.set(row.jobId, { level: row.level, progress: row.progress });
      }
    }

    return new Map(
      memberIds.map((memberId) => [memberId, { active: active.get(memberId) ?? null, jobs: levels.get(memberId) ?? new Map() }]),
    );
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
