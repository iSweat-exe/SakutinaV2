import type { AutoXpSource, ProgressSettings } from "@/domain/progress/progress-types.ts";

/** Un gain ne descend jamais sous cette part de sa valeur de base, même après beaucoup de gains dans la journée. */
const MIN_PERCENT_OF_BASE = 20;

/**
 * XP d'un gain quand le membre en a déjà obtenu `earlierToday` de cette source aujourd'hui : chaque gain vaut
 * `decayPercent` % de moins que le précédent, jusqu'à 20 % de la valeur de base (au moins 1).
 */
export function decayedGain(base: number, earlierToday: number, decayPercent: number): number {
  if (base <= 0) {
    return 0;
  }

  const factor = Math.max((1 - decayPercent / 100) ** Math.max(earlierToday, 0), MIN_PERCENT_OF_BASE / 100);

  return Math.max(Math.floor(base * factor), 1);
}

export function baseXp(settings: ProgressSettings, source: AutoXpSource): number {
  return source === "message" ? settings.messageXp : source === "voice" ? settings.voiceXp : settings.reactionXp;
}

/** Ce que rapporte un niveau : `bp` points de base de la réserve, entre le minimum et le maximum, jamais plus que la réserve. */
export function levelReward(
  reserve: number,
  settings: Pick<ProgressSettings, "levelRewardBp" | "levelRewardMin" | "levelRewardMax">,
): number {
  if (reserve <= 0 || settings.levelRewardBp <= 0) {
    return 0;
  }

  const share = Math.floor((reserve * settings.levelRewardBp) / 10_000);

  return Math.min(Math.max(share, settings.levelRewardMin), settings.levelRewardMax, reserve);
}
