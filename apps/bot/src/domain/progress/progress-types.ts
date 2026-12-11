/** Réglages de la progression d'un serveur (écrits par le panneau, lus par le bot). Coupée par défaut. */
export type ProgressSettings = Readonly<{
  enabled: boolean;
  /** XP d'un message, au plus une fois par `messageCooldownSeconds`. */
  messageXp: number;
  messageCooldownSeconds: number;
  /** XP par minute passée en vocal (avec au moins un autre membre, sans être sourd). */
  voiceXp: number;
  reactionXp: number;
  /** Chaque gain de la journée pour une même source vaut `decayPercent` % de moins que le précédent. */
  decayPercent: number;
  /** XP automatique maximale par membre et par jour (0 = sans plafond). */
  dailyXpCap: number;
  /** Un niveau gagné rapporte ce nombre de points de base (1/100 %) de la réserve… */
  levelRewardBp: number;
  /** … au moins et au plus ces montants. */
  levelRewardMin: number;
  levelRewardMax: number;
  /** Part de la réserve (‰) consacrée chaque jour à toutes les récompenses de progression. */
  rewardBudgetPermille: number;
  announceLevelUp: boolean;
}>;

export const DEFAULT_PROGRESS_SETTINGS: ProgressSettings = {
  enabled: false,
  messageXp: 5,
  messageCooldownSeconds: 60,
  voiceXp: 2,
  reactionXp: 1,
  decayPercent: 3,
  dailyXpCap: 600,
  levelRewardBp: 2,
  levelRewardMin: 20,
  levelRewardMax: 5000,
  rewardBudgetPermille: 20,
  announceLevelUp: true,
};

/** D'où vient l'XP : les trois premières sont automatiques, les autres sont des récompenses. */
export const XP_SOURCES = ["message", "voice", "reaction", "event", "achievement", "quest", "job", "community"] as const;
export type XpSource = (typeof XP_SOURCES)[number];
export type AutoXpSource = Extract<XpSource, "message" | "voice" | "reaction">;

/** Réglages communs de la progression : annonces, quêtes, fuseau du serveur, plafond de création d'argent. */
export type ProgressFeatures = Readonly<{
  announceChannelId: string | null;
  questsEnabled: boolean;
  timezone: string;
  communityMintBp: number;
  jobsEnabled: boolean;
  jobSwitchHours: number;
}>;

export const DEFAULT_PROGRESS_FEATURES: ProgressFeatures = {
  announceChannelId: null,
  questsEnabled: false,
  timezone: "Europe/Paris",
  communityMintBp: 20,
  jobsEnabled: false,
  jobSwitchHours: 72,
};

/** Où en est un membre dans un métier, et le métier qu'il exerce. */
export type JobProgress = Readonly<{ level: number; progress: number }>;
export type JobState = Readonly<{ active: Readonly<{ jobId: string; chosenAt: Date }> | null; jobs: ReadonlyMap<string, JobProgress> }>;

/** Une quête solo d'un membre pour une période. */
export type QuestRow = Readonly<{ questId: string; goal: number; progress: number; doneAt: Date | null }>;

/** La quête communautaire d'une semaine. */
export type CommunityRow = Readonly<{ questId: string; goal: number; progress: number; doneAt: Date | null; minted: number }>;

/** Événement marquant d'un membre, pour sa chronologie (niveau gagné, succès, quête…). Jamais un contenu de message. */
export type ProgressEventInput = Readonly<{
  guildId: string;
  memberId: string;
  kind: string;
  ref?: string;
  xp?: number;
  coins?: number;
  detail?: Readonly<Record<string, unknown>>;
  at: Date;
}>;

export type LevelUp = Readonly<{ level: number; coins: number }>;

export type XpGain = Readonly<{ xp: number; total: number; levelUps: readonly LevelUp[] }>;
