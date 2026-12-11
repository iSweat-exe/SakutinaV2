import { MAX_XP } from "@/domain/community/xp.ts";
import type { CatalogEntry } from "@/domain/progress/catalog.ts";
import type { ProgressStore } from "@/domain/progress/progress-store.ts";
import {
  DEFAULT_PROGRESS_FEATURES,
  DEFAULT_PROGRESS_SETTINGS,
  type CommunityRow,
  type JobState,
  type ProgressEventInput,
  type ProgressFeatures,
  type ProgressSettings,
  type QuestRow,
  type XpSource,
} from "@/domain/progress/progress-types.ts";

/** Stockage de développement et de test : perdu au redémarrage. Les réglages s'y posent directement (le panneau n'y est pas). */
export class MemoryProgressStore implements ProgressStore {
  readonly configured = new Map<string, ProgressSettings>();
  /** L'XP par `serveur:membre` : partagée avec `MemoryCommunityStore.xp`, comme `member_xp` l'est en base. */
  constructor(readonly xp: Map<string, number> = new Map<string, number>()) {}

  readonly rewarded = new Map<string, number>();
  readonly hourly: Array<Readonly<{ guildId: string; memberId: string; hour: number; source: XpSource; xp: number }>> = [];
  readonly budgets = new Map<string, { budget: number; paid: number }>();
  readonly events: ProgressEventInput[] = [];
  readonly stats = new Map<string, Record<string, number>>();
  readonly unlocks = new Map<string, Map<string, Date>>();
  readonly catalog: CatalogEntry[] = [];
  readonly members = new Map<string, number>();
  readonly announce = new Map<string, string>();
  readonly featureSettings = new Map<string, Partial<ProgressFeatures>>();
  readonly quests = new Map<string, QuestRow[]>();
  readonly community = new Map<string, CommunityRow>();
  readonly jobLevels = new Map<string, Map<string, { level: number; progress: number }>>();
  readonly jobChoices = new Map<string, { jobId: string; chosenAt: Date }>();
  readonly contributions = new Map<string, Map<string, number>>();

  async settings(guildId: string): Promise<ProgressSettings> {
    return this.configured.get(guildId) ?? DEFAULT_PROGRESS_SETTINGS;
  }

  async gainXp(
    guildId: string,
    memberId: string,
    amount: number,
    source: XpSource,
    at: Date,
  ): Promise<Readonly<{ total: number; rewardedLevel: number }>> {
    const key = `${guildId}:${memberId}`;
    const total = Math.min((this.xp.get(key) ?? 0) + amount, MAX_XP);
    this.xp.set(key, total);
    this.hourly.push({ guildId, memberId, hour: Math.floor(at.getTime() / 3_600_000) * 3_600_000, source, xp: amount });

    return { total, rewardedLevel: this.rewarded.get(key) ?? 0 };
  }

  async claimLevels(guildId: string, memberId: string, level: number): Promise<number> {
    const key = `${guildId}:${memberId}`;
    const rewarded = this.rewarded.get(key) ?? 0;

    if (rewarded >= level) {
      return level;
    }

    this.rewarded.set(key, level);

    return rewarded;
  }

  async claimBudget(guildId: string, day: string, wanted: number, budgetIfNew: number): Promise<number> {
    const key = `${guildId}:${day}`;
    const row = this.budgets.get(key) ?? { budget: budgetIfNew, paid: 0 };
    const granted = Math.max(0, Math.min(wanted, row.budget - row.paid));
    this.budgets.set(key, { budget: row.budget, paid: row.paid + granted });

    return granted;
  }

  async record(event: ProgressEventInput): Promise<void> {
    this.events.push(event);
  }

  async addStats(
    guildId: string,
    memberId: string,
    adds: Readonly<Record<string, number>>,
    bests: Readonly<Record<string, number>>,
  ): Promise<Readonly<Record<string, number>>> {
    const key = `${guildId}:${memberId}`;
    const stats = { ...(this.stats.get(key) ?? {}) };

    for (const [metric, delta] of Object.entries(adds)) {
      stats[metric] = (stats[metric] ?? 0) + delta;
    }

    for (const [metric, value] of Object.entries(bests)) {
      stats[metric] = Math.max(stats[metric] ?? 0, value);
    }

    this.stats.set(key, stats);

    return stats;
  }

  async addStatsMany(
    guildId: string,
    rows: ReadonlyArray<
      Readonly<{ memberId: string; adds: Readonly<Record<string, number>>; bests: Readonly<Record<string, number>> }>
    >,
  ): Promise<ReadonlyMap<string, Readonly<Record<string, number>>>> {
    const result = new Map<string, Readonly<Record<string, number>>>();

    for (const row of rows) {
      result.set(row.memberId, await this.addStats(guildId, row.memberId, row.adds, row.bests));
    }

    return result;
  }

  async unlocksOfMany(guildId: string, memberIds: readonly string[]): Promise<ReadonlyMap<string, ReadonlyMap<string, Date>>> {
    return new Map(await Promise.all(memberIds.map(async (memberId) => [memberId, await this.unlocksOf(guildId, memberId)] as const)));
  }

  async statsOf(guildId: string, memberId: string): Promise<Readonly<Record<string, number>>> {
    return this.stats.get(`${guildId}:${memberId}`) ?? {};
  }

  async unlock(guildId: string, memberId: string, achievementId: string, at: Date): Promise<boolean> {
    const key = `${guildId}:${memberId}`;
    const mine = this.unlocks.get(key) ?? new Map<string, Date>();

    if (mine.has(achievementId)) {
      return false;
    }

    mine.set(achievementId, at);
    this.unlocks.set(key, mine);

    return true;
  }

  async unlocksOf(guildId: string, memberId: string): Promise<ReadonlyMap<string, Date>> {
    return this.unlocks.get(`${guildId}:${memberId}`) ?? new Map();
  }

  async unlockCounts(guildId: string): Promise<Readonly<{ members: number; counts: ReadonlyMap<string, number> }>> {
    const counts = new Map<string, number>();

    for (const [key, mine] of this.unlocks) {
      if (key.startsWith(`${guildId}:`)) {
        for (const id of mine.keys()) {
          counts.set(id, (counts.get(id) ?? 0) + 1);
        }
      }
    }

    return { members: this.members.get(guildId) ?? 0, counts };
  }

  async syncCatalog(entries: readonly CatalogEntry[]): Promise<void> {
    this.catalog.splice(0, this.catalog.length, ...entries);
  }

  async announceChannel(guildId: string): Promise<string | null> {
    return this.announce.get(guildId) ?? null;
  }

  async features(guildId: string): Promise<ProgressFeatures> {
    return { ...DEFAULT_PROGRESS_FEATURES, announceChannelId: this.announce.get(guildId) ?? null, ...this.featureSettings.get(guildId) };
  }

  async memberCount(guildId: string): Promise<number> {
    return this.members.get(guildId) ?? 0;
  }

  async questsOf(guildId: string, memberId: string, period: "daily" | "weekly", start: string): Promise<readonly QuestRow[]> {
    return this.quests.get(`${guildId}:${memberId}:${period}:${start}`) ?? [];
  }

  async assignQuests(
    guildId: string,
    memberId: string,
    period: "daily" | "weekly",
    start: string,
    quests: ReadonlyArray<Readonly<{ questId: string; goal: number }>>,
  ): Promise<void> {
    const key = `${guildId}:${memberId}:${period}:${start}`;
    const rows = this.quests.get(key) ?? [];

    for (const quest of quests) {
      if (!rows.some((row) => row.questId === quest.questId)) {
        rows.push({ questId: quest.questId, goal: quest.goal, progress: 0, doneAt: null });
      }
    }

    this.quests.set(key, rows);
  }

  async assignQuestsMany(
    guildId: string,
    period: "daily" | "weekly",
    start: string,
    rows: ReadonlyArray<Readonly<{ memberId: string; quests: ReadonlyArray<Readonly<{ questId: string; goal: number }>> }>>,
  ): Promise<void> {
    for (const row of rows) {
      await this.assignQuests(guildId, row.memberId, period, start, row.quests);
    }
  }

  async advanceQuestsMany(
    guildId: string,
    period: "daily" | "weekly",
    start: string,
    steps: ReadonlyArray<Readonly<{ memberId: string; questId: string; delta: number }>>,
    at: Date,
  ): Promise<ReadonlyArray<Readonly<{ memberId: string; questId: string }>>> {
    const completed: { memberId: string; questId: string }[] = [];

    for (const step of steps) {
      const result = await this.advanceQuest(guildId, step.memberId, period, start, step.questId, step.delta, at);

      if (result?.completed) {
        completed.push({ memberId: step.memberId, questId: step.questId });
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
    const rows = this.quests.get(`${guildId}:${memberId}:${period}:${start}`) ?? [];
    const index = rows.findIndex((row) => row.questId === questId);
    const row = rows[index];

    if (!row || row.doneAt) {
      return null;
    }

    const progress = Math.min(row.goal, row.progress + delta);
    const completed = progress >= row.goal;
    rows[index] = { ...row, progress, doneAt: completed ? at : null };

    return { progress, goal: row.goal, completed };
  }

  async communityQuest(guildId: string, week: string, create: Readonly<{ questId: string; goal: number }>): Promise<CommunityRow> {
    const key = `${guildId}:${week}`;
    const existing = this.community.get(key);

    if (existing) {
      return existing;
    }

    const row: CommunityRow = { questId: create.questId, goal: create.goal, progress: 0, doneAt: null, minted: 0 };
    this.community.set(key, row);

    return row;
  }

  async contribute(
    guildId: string,
    week: string,
    memberId: string,
    delta: number,
    at: Date,
  ): Promise<Readonly<{ row: CommunityRow; completed: boolean }>> {
    const key = `${guildId}:${week}`;
    const current = this.community.get(key)!;
    const mine = this.contributions.get(key) ?? new Map<string, number>();
    mine.set(memberId, (mine.get(memberId) ?? 0) + delta);
    this.contributions.set(key, mine);

    const progress = current.progress + delta;
    const completed = !current.doneAt && progress >= current.goal;
    const row = { ...current, progress, doneAt: completed ? at : current.doneAt };
    this.community.set(key, row);

    return { row, completed };
  }

  async contributeMany(
    guildId: string,
    week: string,
    entries: ReadonlyArray<Readonly<{ memberId: string; delta: number }>>,
    at: Date,
  ): Promise<Readonly<{ row: CommunityRow; completed: boolean }>> {
    let last: Readonly<{ row: CommunityRow; completed: boolean }> | null = null;
    let completed = false;

    for (const entry of entries) {
      last = await this.contribute(guildId, week, entry.memberId, entry.delta, at);
      completed ||= last.completed;
    }

    return { row: last!.row, completed };
  }

  async contributors(guildId: string, week: string): Promise<ReadonlyArray<Readonly<{ memberId: string; amount: number }>>> {
    return [...(this.contributions.get(`${guildId}:${week}`) ?? new Map<string, number>())].map(([memberId, amount]) => ({
      memberId,
      amount,
    }));
  }

  async setCommunityMinted(guildId: string, week: string, minted: number): Promise<void> {
    const row = this.community.get(`${guildId}:${week}`);

    if (row) {
      this.community.set(`${guildId}:${week}`, { ...row, minted });
    }
  }

  async jobsOf(guildId: string, memberId: string): Promise<JobState> {
    return {
      active: this.jobChoices.get(`${guildId}:${memberId}`) ?? null,
      jobs: new Map(this.jobLevels.get(`${guildId}:${memberId}`) ?? []),
    };
  }

  async jobsOfMany(guildId: string, memberIds: readonly string[]): Promise<ReadonlyMap<string, JobState>> {
    return new Map(await Promise.all(memberIds.map(async (memberId) => [memberId, await this.jobsOf(guildId, memberId)] as const)));
  }

  async chooseJob(guildId: string, memberId: string, jobId: string, at: Date): Promise<void> {
    this.jobChoices.set(`${guildId}:${memberId}`, { jobId, chosenAt: at });
  }

  async saveJob(
    guildId: string,
    memberId: string,
    jobId: string,
    expectedLevel: number,
    level: number,
    progress: number,
  ): Promise<boolean> {
    const key = `${guildId}:${memberId}`;
    const jobs = this.jobLevels.get(key) ?? new Map<string, { level: number; progress: number }>();

    if ((jobs.get(jobId)?.level ?? 0) !== expectedLevel) {
      return false;
    }

    jobs.set(jobId, { level, progress });
    this.jobLevels.set(key, jobs);

    return true;
  }

  async forget(guildId: string, memberId: string): Promise<void> {
    this.jobLevels.delete(`${guildId}:${memberId}`);
    this.jobChoices.delete(`${guildId}:${memberId}`);

    for (const key of [...this.quests.keys()]) {
      if (key.startsWith(`${guildId}:${memberId}:`)) {
        this.quests.delete(key);
      }
    }

    for (const mine of this.contributions.values()) {
      mine.delete(memberId);
    }

    this.stats.delete(`${guildId}:${memberId}`);
    this.unlocks.delete(`${guildId}:${memberId}`);
    this.xp.delete(`${guildId}:${memberId}`);
    this.rewarded.delete(`${guildId}:${memberId}`);
    this.hourly.splice(0, this.hourly.length, ...this.hourly.filter((row) => !(row.guildId === guildId && row.memberId === memberId)));
    this.events.splice(
      0,
      this.events.length,
      ...this.events.filter((event) => !(event.guildId === guildId && event.memberId === memberId)),
    );
  }

  async purgeExpired(before: Date): Promise<number> {
    const kept = this.hourly.filter((row) => row.hour >= before.getTime());
    const removed = this.hourly.length - kept.length;
    this.hourly.splice(0, this.hourly.length, ...kept);

    return removed;
  }
}
