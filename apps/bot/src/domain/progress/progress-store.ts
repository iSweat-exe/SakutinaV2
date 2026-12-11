import type { CatalogEntry } from "@/domain/progress/catalog.ts";
import type {
  CommunityRow,
  JobState,
  ProgressEventInput,
  ProgressFeatures,
  ProgressSettings,
  QuestRow,
  XpSource,
} from "@/domain/progress/progress-types.ts";

/** Persistance de la progression. Les réglages s'écrivent depuis le panneau ; le bot les lit et tient le reste. */
export interface ProgressStore {
  settings(guildId: string): Promise<ProgressSettings>;

  /**
   * Ajoute de l'XP (plafonnée), la compte dans l'heure et la source, et renvoie le total avec le niveau déjà récompensé
   * (un seul aller-retour : le service ne demande `claimLevels` que si un niveau est franchi).
   */
  gainXp(
    guildId: string,
    memberId: string,
    amount: number,
    source: XpSource,
    at: Date,
  ): Promise<Readonly<{ total: number; rewardedLevel: number }>>;

  /**
   * Marque les niveaux jusqu'à `level` comme récompensés et renvoie le niveau récompensé jusque-là ; si `level` ne
   * dépasse pas ce niveau, ne change rien et renvoie `level` (rien à payer). Atomique : un niveau ne paie qu'une fois.
   */
  claimLevels(guildId: string, memberId: string, level: number): Promise<number>;

  /**
   * Réserve jusqu'à `wanted` pièces sur le budget du jour (`day`, `AAAA-MM-JJ`) et renvoie ce qui est accordé. Le
   * budget du jour est fixé à `budgetIfNew` à la première demande du jour.
   */
  claimBudget(guildId: string, day: string, wanted: number, budgetIfNew: number): Promise<number>;

  /** Ajoute un événement à la chronologie du membre. */
  record(event: ProgressEventInput): Promise<void>;

  /**
   * Ajoute aux compteurs du membre (`adds`) et retient ses meilleurs scores (`bests`), puis renvoie tous ses compteurs
   * après l'écriture.
   */
  addStats(
    guildId: string,
    memberId: string,
    adds: Readonly<Record<string, number>>,
    bests: Readonly<Record<string, number>>,
  ): Promise<Readonly<Record<string, number>>>;

  /** Comme `addStats` pour tout un lot de membres du serveur ; renvoie les compteurs de chacun après l'écriture. */
  addStatsMany(
    guildId: string,
    rows: ReadonlyArray<Readonly<{ memberId: string; adds: Readonly<Record<string, number>>; bests: Readonly<Record<string, number>> }>>,
  ): Promise<ReadonlyMap<string, Readonly<Record<string, number>>>>;

  /** Les succès de plusieurs membres d'un coup (un membre sans succès a une carte vide). */
  unlocksOfMany(guildId: string, memberIds: readonly string[]): Promise<ReadonlyMap<string, ReadonlyMap<string, Date>>>;

  /** Tous les compteurs d'un membre. */
  statsOf(guildId: string, memberId: string): Promise<Readonly<Record<string, number>>>;

  /** Débloque un succès ; `false` s'il l'était déjà (rien n'est réécrit). */
  unlock(guildId: string, memberId: string, achievementId: string, at: Date): Promise<boolean>;

  /** Les succès d'un membre avec leur date de déblocage. */
  unlocksOf(guildId: string, memberId: string): Promise<ReadonlyMap<string, Date>>;

  /** Combien de membres ont débloqué chaque succès sur ce serveur, et combien de membres le serveur compte. */
  unlockCounts(guildId: string): Promise<Readonly<{ members: number; counts: ReadonlyMap<string, number> }>>;

  /** Écrit le catalogue (le panneau le lit) : ajoute ou met à jour chaque entrée, retire celles qui n'existent plus. */
  syncCatalog(entries: readonly CatalogEntry[]): Promise<void>;

  /** Salon où annoncer succès, quêtes et métiers terminés (réglé depuis le panneau), s'il y en a un. */
  announceChannel(guildId: string): Promise<string | null>;

  /** Réglages communs du serveur (annonces, quêtes, fuseau, plafond de création d'argent). */
  features(guildId: string): Promise<ProgressFeatures>;

  /** Nombre de membres présents du serveur. */
  memberCount(guildId: string): Promise<number>;

  /** Les quêtes solo d'un membre pour la période (`daily` ou `weekly`) qui commence le jour `start` (`AAAA-MM-JJ`). */
  questsOf(guildId: string, memberId: string, period: "daily" | "weekly", start: string): Promise<readonly QuestRow[]>;

  /** Donne ces quêtes au membre pour la période (celles qu'il a déjà ne changent pas). */
  assignQuests(
    guildId: string,
    memberId: string,
    period: "daily" | "weekly",
    start: string,
    quests: ReadonlyArray<Readonly<{ questId: string; goal: number }>>,
  ): Promise<void>;

  /** Comme `assignQuests` pour plusieurs membres d'un coup. */
  assignQuestsMany(
    guildId: string,
    period: "daily" | "weekly",
    start: string,
    rows: ReadonlyArray<Readonly<{ memberId: string; quests: ReadonlyArray<Readonly<{ questId: string; goal: number }>> }>>,
  ): Promise<void>;

  /** Comme `advanceQuest` pour plusieurs membres d'un coup ; renvoie les quêtes que cet appel termine. */
  advanceQuestsMany(
    guildId: string,
    period: "daily" | "weekly",
    start: string,
    steps: ReadonlyArray<Readonly<{ memberId: string; questId: string; delta: number }>>,
    at: Date,
  ): Promise<ReadonlyArray<Readonly<{ memberId: string; questId: string }>>>;

  /**
   * Fait avancer une quête de `delta` (jamais au-delà de l'objectif). `completed` n'est vrai que pour l'appel qui la
   * termine : atomique, une quête ne paie qu'une fois. `null` si la quête n'existe pas ou est déjà faite.
   */
  advanceQuest(
    guildId: string,
    memberId: string,
    period: "daily" | "weekly",
    start: string,
    questId: string,
    delta: number,
    at: Date,
  ): Promise<Readonly<{ progress: number; goal: number; completed: boolean }> | null>;

  /** La quête communautaire de la semaine `week` ; créée avec `create` si le serveur n'en a pas encore. */
  communityQuest(guildId: string, week: string, create: Readonly<{ questId: string; goal: number }>): Promise<CommunityRow>;

  /** Ajoute la part d'un membre à la quête communautaire ; `completed` n'est vrai que pour l'appel qui atteint l'objectif. */
  contribute(
    guildId: string,
    week: string,
    memberId: string,
    delta: number,
    at: Date,
  ): Promise<Readonly<{ row: CommunityRow; completed: boolean }>>;

  /** Comme `contribute` pour plusieurs membres d'un coup : `completed` n'est vrai que si ce lot atteint l'objectif. */
  contributeMany(
    guildId: string,
    week: string,
    entries: ReadonlyArray<Readonly<{ memberId: string; delta: number }>>,
    at: Date,
  ): Promise<Readonly<{ row: CommunityRow; completed: boolean }>>;

  /** Ce que chaque membre a apporté cette semaine. */
  contributors(guildId: string, week: string): Promise<ReadonlyArray<Readonly<{ memberId: string; amount: number }>>>;

  /** Retient l'argent que la quête communautaire de la semaine a fait entrer dans la réserve. */
  setCommunityMinted(guildId: string, week: string, minted: number): Promise<void>;

  /** Le métier exercé et la progression de plusieurs membres d'un coup. */
  jobsOfMany(guildId: string, memberIds: readonly string[]): Promise<ReadonlyMap<string, JobState>>;

  /** Le métier exercé par un membre et son niveau dans chacun de ceux qu'il a essayés. */
  jobsOf(guildId: string, memberId: string): Promise<JobState>;

  /** Choisit le métier exercé (la règle du délai est vérifiée par le service). */
  chooseJob(guildId: string, memberId: string, jobId: string, at: Date): Promise<void>;

  /**
   * Enregistre le niveau et l'avancement d'un métier si le niveau stocké est encore `expectedLevel` (sinon `false` :
   * une autre écriture est passée, rien n'est changé). Un niveau ne se paie donc qu'une fois.
   */
  saveJob(guildId: string, memberId: string, jobId: string, expectedLevel: number, level: number, progress: number): Promise<boolean>;

  /** `/me forget` : tout ce que la progression garde de ce membre sur ce serveur. */
  forget(guildId: string, memberId: string): Promise<void>;

  /** Purge de rétention : l'XP par heure d'avant `before` et les budgets d'avant `before`. */
  purgeExpired(before: Date): Promise<number>;
}
