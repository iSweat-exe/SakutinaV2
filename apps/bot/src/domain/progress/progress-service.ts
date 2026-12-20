import { TtlCache } from "@/shared/ttl-cache.ts";
import { levelOf } from "@/domain/community/xp.ts";
import type { Account, LedgerEntry } from "@/domain/economy/economy-types.ts";
import { ACHIEVEMENTS, catalogEntries, type AchievementDef } from "@/domain/progress/catalog.ts";
import {
  COMMUNITY_MIN_SHARE_PERMILLE,
  COMMUNITY_QUESTS,
  COMMUNITY_XP,
  communityGoal,
  drawCommunityQuest,
  drawQuests,
  periodStart,
  questCatalogEntries,
  type CommunityQuestDef,
  type QuestDef,
  type QuestPeriod,
} from "@/domain/progress/quests.ts";
import { JOBS, JOB_LEVELS, jobCatalogEntries, jobDef, jobReward, jobTarget, type JobDef } from "@/domain/progress/jobs.ts";
import { MetricBuffer, type MetricBatch } from "@/domain/progress/metric-buffer.ts";
import { isBestMetric, metricsOfEntry, type Metric } from "@/domain/progress/metrics.ts";
import type { ProgressStore } from "@/domain/progress/progress-store.ts";
import type {
  AutoXpSource,
  CommunityRow,
  JobState,
  LevelUp,
  ProgressFeatures,
  ProgressSettings,
  QuestRow,
  XpGain,
  XpSource,
} from "@/domain/progress/progress-types.ts";
import { XpLimiter } from "@/domain/progress/xp-limiter.ts";
import { levelReward } from "@/domain/progress/xp-rules.ts";
import { logger } from "@/shared/logger.ts";

/** Ce que la progression demande à l'économie : la réserve du serveur et un versement depuis elle. Aucune pièce n'est créée. */
export interface RewardPayer {
  reserve(guildId: string): Promise<number>;
  /** Verse `amount` à `memberId` depuis la réserve (dans la limite de son solde) ; renvoie ce qui est versé. La même clé ne paie qu'une fois. */
  pay(guildId: string, memberId: string, amount: number, key: string, reason: string): Promise<number>;
  /** Quête communautaire terminée : l'économie fait entrer de l'argent dans la réserve (plafonné) ; renvoie ce qui est entré. */
  mint(guildId: string, bp: number): Promise<number>;
}

export const PROGRESS_SETTINGS_TTL_MS = 10_000;

/** Ce que la progression annonce quand quelqu'un franchit un cap (le salon des annonces, s'il y en a un). */
export type ProgressNotice =
  | Readonly<{ kind: "achievement"; guildId: string; memberId: string; id: string; xp: number; coins: number }>
  | Readonly<{ kind: "quest"; guildId: string; memberId: string; id: string; period: QuestPeriod; xp: number; coins: number }>
  | Readonly<{ kind: "community"; guildId: string; id: string; minted: number; contributors: number }>
  | Readonly<{ kind: "job"; guildId: string; memberId: string; id: string; level: number; xp: number; coins: number }>
  /** A member reached `level` (announced by the level-up message itself; automations listen to it). */
  | Readonly<{ kind: "level"; guildId: string; memberId: string; level: number }>;

/** Un métier vu par un membre : son niveau, l'avancement vers le niveau suivant et ce que ce niveau demande. */
export type JobView = Readonly<{ def: JobDef; level: number; progress: number; target: number | null; active: boolean }>;
export type JobBoard = Readonly<{ enabled: boolean; switchHours: number; canSwitchAt: Date | null; jobs: readonly JobView[] }>;
export type ChooseJobResult =
  Readonly<{ ok: true; jobId: string }> | Readonly<{ ok: false; reason: "disabled" | "unknown" | "same" | "wait"; canSwitchAt?: Date }>;

/** Les quêtes d'un membre : du jour et de la semaine, avec leur avancement, et celle de la communauté. */
export type QuestView = Readonly<{ def: QuestDef; progress: number; goal: number; doneAt: Date | null }>;
export type QuestBoard = Readonly<{
  enabled: boolean;
  timezone: string;
  daily: readonly QuestView[];
  weekly: readonly QuestView[];
  community: Readonly<{ def: CommunityQuestDef; row: CommunityRow; mine: number }> | null;
}>;

/** Un succès vu par un membre : sa définition, sa date de déblocage, son avancement et la part du serveur qui l'a. */
export type AchievementView = Readonly<{ def: AchievementDef; unlockedAt: Date | null; progress: number; percent: number }>;

export type AchievementBoard = Readonly<{ members: number; items: readonly AchievementView[] }>;
/** Niveaux payés au plus par gain : un gain géant (XP d'un succès) ne verse pas des centaines de niveaux d'un coup. */
const MAX_LEVELS_PER_GAIN = 25;

/**
 * XP, niveaux et récompenses. Les pièces viennent de la réserve, dans la limite d'un budget par jour (une part de la
 * réserve fixée par le serveur) : un jour de récompenses ne peut pas la vider, et aucune pièce n'est créée.
 */
export class ProgressService {
  private readonly cache: TtlCache<ProgressSettings>;

  constructor(
    private readonly store: ProgressStore,
    private readonly payer: RewardPayer,
    private readonly clock: () => Date = () => new Date(),
    private readonly limiter: XpLimiter = new XpLimiter(),
    private readonly buffer: MetricBuffer = new MetricBuffer(),
  ) {
    this.cache = new TtlCache(PROGRESS_SETTINGS_TTL_MS, () => this.clock().getTime());
  }

  private readonly listeners: Array<(notice: ProgressNotice) => void> = [];

  /** `listener` est appelé pour chaque cap franchi (succès…) : c'est la couche Discord qui l'annonce. */
  onNotice(listener: (notice: ProgressNotice) => void): void {
    this.listeners.push(listener);
  }

  async settings(guildId: string): Promise<ProgressSettings> {
    return this.cache.peek(guildId) ?? this.cache.get(guildId, () => this.store.settings(guildId));
  }

  /** XP d'un message, d'une minute de vocal ou d'une réaction : `null` si la progression est coupée ou si le délai/plafond l'interdit. */
  async autoXp(guildId: string, memberId: string, source: AutoXpSource): Promise<XpGain | null> {
    const settings = await this.settings(guildId);

    if (!settings.enabled) {
      return null;
    }

    const amount = this.limiter.take(guildId, memberId, source, settings, this.clock());

    return amount > 0 ? this.grantXp(guildId, memberId, amount, source) : null;
  }

  /** Donne de l'XP (gain automatique, événement, succès…), puis paie les niveaux franchis. */
  async grantXp(guildId: string, memberId: string, amount: number, source: XpSource): Promise<XpGain> {
    const at = this.clock();
    const { total, rewardedLevel } = await this.store.gainXp(guildId, memberId, amount, source, at);
    const level = levelOf(total);
    this.buffer.best(guildId, memberId, "level", level);
    // Le niveau récompensé revient avec le gain : la réservation (transaction) n'a lieu que si un niveau est franchi.
    const rewarded = level > rewardedLevel ? await this.store.claimLevels(guildId, memberId, level) : level;
    const levelUps: LevelUp[] = [];

    if (level > rewarded) {
      const settings = await this.settings(guildId);

      for (let next = rewarded + 1; next <= Math.min(level, rewarded + MAX_LEVELS_PER_GAIN); next += 1) {
        const coins = settings.enabled
          ? await this.payCoins(
              guildId,
              memberId,
              await this.levelCoins(guildId, settings),
              `level:${next}`,
              `level:${guildId}:${memberId}:${next}`,
            )
          : 0;

        await this.store.record({
          guildId,
          memberId,
          kind: "level_up",
          ref: String(next),
          coins,
          detail: { level: next, xp_total: total },
          at,
        });
        levelUps.push({ level: next, coins });

        for (const listener of this.listeners) {
          listener({ kind: "level", guildId, memberId, level: next });
        }
      }
    }

    return { xp: amount, total, levelUps };
  }

  /**
   * Verse des pièces de récompense depuis la réserve, dans la limite du budget du jour. Renvoie ce qui est versé
   * (0 si le budget du jour est épuisé). `reason` figure au grand livre ; la même `key` ne paie qu'une fois.
   */
  async payCoins(guildId: string, memberId: string, wanted: number, reason: string, key: string): Promise<number> {
    if (wanted <= 0) {
      return 0;
    }

    const settings = await this.settings(guildId);
    const reserve = await this.payer.reserve(guildId);
    const day = this.clock().toISOString().slice(0, 10);
    const granted = await this.store.claimBudget(
      guildId,
      day,
      wanted,
      Math.floor((Math.max(reserve, 0) * settings.rewardBudgetPermille) / 1000),
    );

    return granted > 0 ? this.payer.pay(guildId, memberId, granted, key, reason) : 0;
  }

  /** Compte `delta` de plus pour ce membre (un message, une minute de vocal…) : mémoire seulement, écrit par `flush`. */
  note(guildId: string, memberId: string, metric: Metric, delta = 1): void {
    if (isBestMetric(metric)) {
      this.buffer.best(guildId, memberId, metric, delta);
    } else {
      this.buffer.add(guildId, memberId, metric, delta);
    }
  }

  /** Compte ce qu'une écriture du grand livre fait avancer (travail, paiement, partie…). */
  noteEntry(entry: LedgerEntry, account: Account): void {
    for (const change of metricsOfEntry(entry, account.dailyStreak)) {
      this.note(entry.guildId, entry.memberId, change.metric, "delta" in change ? change.delta : change.best);
    }
  }

  /**
   * Écrit les compteurs en attente (chaque minute) puis débloque les succès atteints. Un serveur dont la progression
   * est coupée n'est pas compté. Le lot s'écrit par serveur, en quelques requêtes pour tous les membres : le coût ne
   * dépend plus du nombre de membres actifs. Une erreur sur un serveur n'empêche pas les autres.
   */
  async flush(): Promise<void> {
    await this.write(this.buffer.drain());
  }

  /** Écrit seulement ce qui attend pour ce membre : ses commandes de lecture voient ses propres compteurs sans attendre ceux des autres. */
  private flushMember(guildId: string, memberId: string): Promise<void> {
    return this.write(this.buffer.take(guildId, memberId));
  }

  private async write(batches: readonly MetricBatch[]): Promise<void> {
    const byGuild = new Map<string, MetricBatch[]>();

    for (const batch of batches) {
      byGuild.set(batch.guildId, [...(byGuild.get(batch.guildId) ?? []), batch]);
    }

    for (const [guildId, list] of byGuild) {
      try {
        await this.writeGuild(guildId, list);
      } catch (error) {
        logger.warn("Progress flush failed", { guildId, error: error instanceof Error ? error.message : String(error) });
      }
    }
  }

  private async writeGuild(guildId: string, list: readonly MetricBatch[]): Promise<void> {
    const features = await this.store.features(guildId);

    if ((await this.settings(guildId)).enabled) {
      const stats = await this.store.addStatsMany(
        guildId,
        list.map(({ memberId, adds, bests }) => ({ memberId, adds, bests })),
      );
      const unlocks = await this.store.unlocksOfMany(
        guildId,
        list.map((batch) => batch.memberId),
      );

      for (const { memberId } of list) {
        await this.unlockAchievements(guildId, memberId, stats.get(memberId) ?? {}, unlocks.get(memberId));
      }
    }

    if (features.questsEnabled) {
      await this.advanceQuests(guildId, features, list);
    }

    if (features.jobsEnabled) {
      await this.advanceJobs(guildId, list);
    }
  }

  /** Fait avancer les quêtes (solo, puis communautaire) de ce que viennent de faire les membres du lot. */
  private async advanceQuests(guildId: string, features: ProgressFeatures, list: readonly MetricBatch[]): Promise<void> {
    const now = this.clock();

    for (const period of ["daily", "weekly"] as const) {
      const start = periodStart(now, features.timezone, period);
      const assign: Array<{ memberId: string; quests: Array<{ questId: string; goal: number }> }> = [];
      const steps: Array<{ memberId: string; questId: string; delta: number }> = [];
      const defs = new Map<string, QuestDef>();

      for (const { memberId, adds } of list) {
        const drawn = drawQuests(guildId, memberId, period, start);
        const touched = drawn.filter((def) => (adds[def.metric] ?? 0) > 0);

        if (touched.length === 0) {
          continue;
        }

        assign.push({ memberId, quests: drawn.map((def) => ({ questId: def.id, goal: def.goal })) });

        for (const def of touched) {
          steps.push({ memberId, questId: def.id, delta: adds[def.metric]! });
          defs.set(`${memberId}:${def.id}`, def);
        }
      }

      if (steps.length === 0) {
        continue;
      }

      await this.store.assignQuestsMany(guildId, period, start, assign);

      for (const done of await this.store.advanceQuestsMany(guildId, period, start, steps, now)) {
        const def = defs.get(`${done.memberId}:${done.questId}`);

        if (def) {
          await this.completeQuest(guildId, done.memberId, def, start, now);
        }
      }
    }

    const week = periodStart(now, features.timezone, "weekly");
    const community = drawCommunityQuest(guildId, week);
    const entries = list.map(({ memberId, adds }) => ({ memberId, delta: adds[community.metric] ?? 0 })).filter((entry) => entry.delta > 0);

    if (entries.length === 0) {
      return;
    }

    const row = await this.store.communityQuest(guildId, week, {
      questId: community.id,
      goal: communityGoal(community, await this.store.memberCount(guildId)),
    });

    // Une quête déjà faite ne compte plus : l'argent ne naît qu'une fois par semaine.
    if (!row.doneAt) {
      const step = await this.store.contributeMany(guildId, week, entries, now);

      if (step.completed) {
        await this.completeCommunity(guildId, week, step.row, features.communityMintBp, now);
      }
    }
  }

  /**
   * Ce que les membres font avance le métier qu'ils exercent : à chaque objectif atteint, le niveau monte (le surplus
   * passe au niveau suivant) et le niveau rapporte de l'XP et des pièces de la réserve, une seule fois. Rien pour ceux
   * qui n'exercent aucun métier.
   */
  private async advanceJobs(guildId: string, list: readonly MetricBatch[]): Promise<void> {
    const states = await this.store.jobsOfMany(
      guildId,
      list.map((batch) => batch.memberId),
    );

    for (const { memberId, adds } of list) {
      const state = states.get(memberId);

      if (state) {
        await this.advanceJob(guildId, memberId, adds, state);
      }
    }
  }

  private async advanceJob(guildId: string, memberId: string, adds: Readonly<Record<string, number>>, state: JobState): Promise<void> {
    const job = state.active ? jobDef(state.active.jobId) : undefined;
    const gained = job ? (adds[job.metric] ?? 0) : 0;

    if (!job || gained <= 0) {
      return;
    }

    const before = state.jobs.get(job.id) ?? { level: 0, progress: 0 };

    if (before.level >= JOB_LEVELS) {
      return;
    }

    let level = before.level;
    let progress = before.progress + gained;
    const reached: number[] = [];

    while (level < JOB_LEVELS && progress >= jobTarget(job, level + 1)) {
      progress -= jobTarget(job, level + 1);
      level += 1;
      reached.push(level);
    }

    if (!(await this.store.saveJob(guildId, memberId, job.id, before.level, level, level >= JOB_LEVELS ? 0 : progress))) {
      return;
    }

    const at = this.clock();

    for (const reachedLevel of reached) {
      const reward = jobReward(reachedLevel);
      const xp = reward.xp > 0 ? (await this.grantXp(guildId, memberId, reward.xp, "job")).xp : 0;
      const coins = await this.payCoins(
        guildId,
        memberId,
        reward.coins,
        `job:${job.id}:${reachedLevel}`,
        `job:${guildId}:${memberId}:${job.id}:${reachedLevel}`,
      );

      await this.store.record({
        guildId,
        memberId,
        kind: "job",
        ref: `${job.id}:${reachedLevel}`,
        xp,
        coins,
        detail: { job: job.id, level: reachedLevel, target: jobTarget(job, reachedLevel) },
        at,
      });

      for (const listener of this.listeners) {
        listener({ kind: "job", guildId, memberId, id: job.id, level: reachedLevel, xp, coins });
      }
    }
  }

  /** Les métiers d'un membre : le niveau et l'avancement dans chacun, et quand il pourra en changer. */
  async jobBoard(guildId: string, memberId: string): Promise<JobBoard> {
    await this.flushMember(guildId, memberId);
    const [features, state] = await Promise.all([this.store.features(guildId), this.store.jobsOf(guildId, memberId)]);
    const canSwitchAt = state.active ? new Date(state.active.chosenAt.getTime() + features.jobSwitchHours * 3_600_000) : null;

    return {
      enabled: features.jobsEnabled,
      switchHours: features.jobSwitchHours,
      canSwitchAt: canSwitchAt && canSwitchAt.getTime() > this.clock().getTime() ? canSwitchAt : null,
      jobs: JOBS.map((def) => {
        const mine = state.jobs.get(def.id) ?? { level: 0, progress: 0 };

        return {
          def,
          level: mine.level,
          progress: mine.progress,
          target: mine.level >= JOB_LEVELS ? null : jobTarget(def, mine.level + 1),
          active: state.active?.jobId === def.id,
        };
      }),
    };
  }

  /** Choisit le métier exercé. Le premier choix est libre ; changer demande d'attendre `job_switch_hours` après le dernier. La progression de chaque métier est gardée. */
  async chooseJob(guildId: string, memberId: string, jobId: string): Promise<ChooseJobResult> {
    const features = await this.store.features(guildId);

    if (!features.jobsEnabled) {
      return { ok: false, reason: "disabled" };
    }

    if (!jobDef(jobId)) {
      return { ok: false, reason: "unknown" };
    }

    const { active } = await this.store.jobsOf(guildId, memberId);
    const now = this.clock();

    if (active?.jobId === jobId) {
      return { ok: false, reason: "same" };
    }

    if (active) {
      const canSwitchAt = new Date(active.chosenAt.getTime() + features.jobSwitchHours * 3_600_000);

      if (canSwitchAt.getTime() > now.getTime()) {
        return { ok: false, reason: "wait", canSwitchAt };
      }
    }

    await this.store.chooseJob(guildId, memberId, jobId, now);

    return { ok: true, jobId };
  }

  private async completeQuest(guildId: string, memberId: string, def: QuestDef, start: string, at: Date): Promise<void> {
    const xp = def.xp > 0 ? (await this.grantXp(guildId, memberId, def.xp, "quest")).xp : 0;
    const coins = await this.payCoins(guildId, memberId, def.coins, `quest:${def.id}`, `quest:${guildId}:${memberId}:${start}:${def.id}`);

    await this.store.record({
      guildId,
      memberId,
      kind: "quest",
      ref: def.id,
      xp,
      coins,
      detail: { period: def.period, start, goal: def.goal },
      at,
    });

    for (const listener of this.listeners) {
      listener({ kind: "quest", guildId, memberId, id: def.id, period: def.period, xp, coins });
    }
  }

  /**
   * La communauté a fini sa quête : de l'argent entre dans la réserve (plafonné par `community_mint_bp` de la masse
   * monétaire sur 7 jours), et chaque participant reçoit de l'XP. Rien n'est versé aux joueurs directement : l'argent
   * repasse ensuite par le circuit normal.
   */
  private async completeCommunity(guildId: string, week: string, row: CommunityRow, bp: number, at: Date): Promise<void> {
    const minted = await this.payer.mint(guildId, bp);

    await this.store.setCommunityMinted(guildId, week, minted);

    const need = Math.ceil((row.goal * COMMUNITY_MIN_SHARE_PERMILLE) / 1000);
    const contributors = (await this.store.contributors(guildId, week)).filter((entry) => entry.amount >= need);

    for (const { memberId } of contributors) {
      const xp = (await this.grantXp(guildId, memberId, COMMUNITY_XP, "community")).xp;

      await this.store.record({ guildId, memberId, kind: "community", ref: row.questId, xp, coins: 0, detail: { week, minted }, at });
    }

    for (const listener of this.listeners) {
      listener({ kind: "community", guildId, id: row.questId, minted, contributors: contributors.length });
    }
  }

  /** Les quêtes du membre pour aujourd'hui et cette semaine (elles lui sont données au premier appel), et la quête de la communauté. */
  async questBoard(guildId: string, memberId: string): Promise<QuestBoard> {
    await this.flushMember(guildId, memberId);
    const features = await this.store.features(guildId);
    const now = this.clock();
    const view = async (period: QuestPeriod): Promise<readonly QuestView[]> => {
      const start = periodStart(now, features.timezone, period);
      const drawn = drawQuests(guildId, memberId, period, start);

      if (features.questsEnabled) {
        await this.store.assignQuests(
          guildId,
          memberId,
          period,
          start,
          drawn.map((def) => ({ questId: def.id, goal: def.goal })),
        );
      }

      const rows = new Map((await this.store.questsOf(guildId, memberId, period, start)).map((row: QuestRow) => [row.questId, row]));

      return drawn.map((def) => ({
        def,
        progress: rows.get(def.id)?.progress ?? 0,
        goal: def.goal,
        doneAt: rows.get(def.id)?.doneAt ?? null,
      }));
    };
    const [daily, weekly] = await Promise.all([view("daily"), view("weekly")]);
    let community: QuestBoard["community"] = null;

    if (features.questsEnabled) {
      const week = periodStart(now, features.timezone, "weekly");
      const def = drawCommunityQuest(guildId, week);
      const row = await this.store.communityQuest(guildId, week, {
        questId: def.id,
        goal: communityGoal(def, await this.store.memberCount(guildId)),
      });
      const mine = (await this.store.contributors(guildId, week)).find((entry) => entry.memberId === memberId)?.amount ?? 0;

      community = { def: COMMUNITY_QUESTS.find((item) => item.id === row.questId) ?? def, row, mine };
    }

    return { enabled: features.questsEnabled, timezone: features.timezone, daily, weekly, community };
  }

  private async unlockAchievements(
    guildId: string,
    memberId: string,
    stats: Readonly<Record<string, number>>,
    preloaded?: ReadonlyMap<string, Date>,
  ): Promise<void> {
    const mine = preloaded ?? (await this.store.unlocksOf(guildId, memberId));

    for (const def of ACHIEVEMENTS) {
      if (mine.has(def.id) || (stats[def.metric] ?? 0) < def.threshold) {
        continue;
      }

      const at = this.clock();

      if (!(await this.store.unlock(guildId, memberId, def.id, at))) {
        continue;
      }

      const xp = def.xp > 0 ? (await this.grantXp(guildId, memberId, def.xp, "achievement")).xp : 0;
      const coins = await this.payCoins(
        guildId,
        memberId,
        def.coins,
        `achievement:${def.id}`,
        `achievement:${guildId}:${memberId}:${def.id}`,
      );

      await this.store.record({
        guildId,
        memberId,
        kind: "achievement",
        ref: def.id,
        xp,
        coins,
        detail: { metric: def.metric, threshold: def.threshold },
        at,
      });

      for (const listener of this.listeners) {
        listener({ kind: "achievement", guildId, memberId, id: def.id, xp, coins });
      }
    }
  }

  /** Tous les succès avec ce qu'en a débloqué ce membre et la part du serveur qui les a. */
  async achievementBoard(guildId: string, memberId: string): Promise<AchievementBoard> {
    // Ce qui est en attente d'écriture compte déjà : on écrit avant de lire (pour ce membre seulement).
    await this.flushMember(guildId, memberId);
    const [stats, mine, { members, counts }] = await Promise.all([
      this.store.statsOf(guildId, memberId),
      this.store.unlocksOf(guildId, memberId),
      this.store.unlockCounts(guildId),
    ]);

    return {
      members,
      items: ACHIEVEMENTS.map((def) => ({
        def,
        unlockedAt: mine.get(def.id) ?? null,
        progress: Math.min(stats[def.metric] ?? 0, def.threshold),
        percent: members > 0 ? Math.round(((counts.get(def.id) ?? 0) / members) * 1000) / 10 : 0,
      })),
    };
  }

  /** Écrit le catalogue en base (le panneau le lit). À appeler au démarrage. */
  syncCatalog(): Promise<void> {
    return this.store.syncCatalog([...catalogEntries(), ...questCatalogEntries(), ...jobCatalogEntries()]);
  }

  /** Salon des annonces de ce serveur, s'il en a choisi un. */
  announceChannel(guildId: string): Promise<string | null> {
    return this.store.announceChannel(guildId);
  }

  /** Ajoute un événement à la chronologie d'un membre. */
  record(event: Parameters<ProgressStore["record"]>[0]): Promise<void> {
    return this.store.record(event);
  }

  /** `/me forget` : l'XP par heure, la chronologie et les compteurs du jour de ce membre. */
  async forget(guildId: string, memberId: string): Promise<void> {
    this.limiter.forget(guildId, memberId);
    this.buffer.forget(guildId, memberId);
    await this.store.forget(guildId, memberId);
  }

  /** Purge de rétention (30 jours). */
  purgeExpired(now: Date): Promise<number> {
    this.limiter.sweep(now);

    return this.store.purgeExpired(new Date(now.getTime() - 30 * 24 * 3_600_000));
  }

  private async levelCoins(guildId: string, settings: ProgressSettings): Promise<number> {
    return levelReward(await this.payer.reserve(guildId), settings);
  }
}
