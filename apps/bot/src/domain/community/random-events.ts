/**
 * Événements aléatoires : le bot lance de lui-même, dans un salon choisi, une pluie de pièces, une pluie d'XP, un défi
 * de calcul, une partie de pendu, un mot mélangé, une devinette, une course de frappe, un drapeau, un premier à réagir, un quiz ou une suite, pour entretenir l'activité. Réglés depuis le panneau (`panel_set_random_events`),
 * coupés par défaut. Rien n'est écrit en base pendant un événement : seuls le gain et l'XP du gagnant le sont.
 */
export const EVENT_KINDS = [
  "money_drop",
  "xp_drop",
  "math",
  "hangman",
  "unscramble",
  "riddle",
  "typing",
  "flag",
  "react",
  "quiz",
  "sequence",
] as const;

export type EventKind = (typeof EVENT_KINDS)[number];

export type RandomEventSettings = Readonly<{
  enabled: boolean;
  channelId: string | null;
  /** Délai moyen entre deux événements (une marge aléatoire de ±25 % s'y ajoute). */
  intervalMinutes: number;
  kinds: readonly EventKind[];
  /** Pièces d'un gain d'argent. Elles viennent du budget des salaires du jour : jamais créées. */
  moneyReward: number;
  /** XP d'un gain d'XP. */
  xpReward: number;
}>;

export const EVENT_INTERVAL_MIN = 15;
export const EVENT_INTERVAL_MAX = 1_440;
export const EVENT_MONEY_MIN = 10;
export const EVENT_MONEY_MAX = 5_000;
export const EVENT_XP_MIN = 10;
export const EVENT_XP_MAX = 500;

export const DEFAULT_EVENT_SETTINGS: RandomEventSettings = {
  enabled: false,
  channelId: null,
  intervalMinutes: 60,
  kinds: EVENT_KINDS,
  moneyReward: 100,
  xpReward: 50,
};

/** Durée de vie d'un événement avant qu'il ne soit clos sans gagnant. */
export const EVENT_LIFETIME_MS: Readonly<Record<EventKind, number>> = {
  money_drop: 2 * 60_000,
  xp_drop: 2 * 60_000,
  math: 3 * 60_000,
  hangman: 5 * 60_000,
  unscramble: 3 * 60_000,
  riddle: 4 * 60_000,
  typing: 2 * 60_000,
  flag: 2 * 60_000,
  react: 2 * 60_000,
  quiz: 3 * 60_000,
  sequence: 3 * 60_000,
};

/** Ce que gagne celui qui remporte un événement : un défi paie les pièces et la moitié ou la totalité de l'XP. */
export function rewardsOf(
  kind: EventKind,
  settings: Pick<RandomEventSettings, "moneyReward" | "xpReward">,
): Readonly<{ money: number; xp: number }> {
  switch (kind) {
    case "money_drop":
      return { money: settings.moneyReward, xp: 0 };
    case "xp_drop":
      return { money: 0, xp: settings.xpReward };
    case "math":
      return { money: settings.moneyReward, xp: Math.floor(settings.xpReward / 2) };
    case "hangman":
    case "riddle":
    case "quiz":
      return { money: settings.moneyReward, xp: settings.xpReward };
    case "unscramble":
    case "typing":
    case "flag":
    case "react":
    case "sequence":
      return { money: settings.moneyReward, xp: Math.floor(settings.xpReward / 2) };
  }
}
