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
