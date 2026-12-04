/** Points d'expérience : un score par serveur, gagné en remportant les événements aléatoires. Le niveau en découle. */
export const MAX_XP = 1_000_000_000;

/** XP nécessaire pour atteindre un niveau : 100 × niveau². */
export function xpForLevel(level: number): number {
  return 100 * level * level;
}

/** Niveau d'un total d'XP : le plus grand `n` tel que `100 × n² ≤ xp`. */
export function levelOf(xp: number): number {
  let level = Math.floor(Math.sqrt(Math.max(xp, 0) / 100));

  // Les flottants peuvent se tromper d'une unité près d'un seuil.
  while (xpForLevel(level + 1) <= xp) {
    level += 1;
  }

  while (level > 0 && xpForLevel(level) > xp) {
    level -= 1;
  }

  return level;
}

/** Avancement vers le niveau suivant. */
export function progressOf(xp: number): Readonly<{ level: number; into: number; needed: number }> {
  const level = levelOf(xp);

  return { level, into: xp - xpForLevel(level), needed: xpForLevel(level + 1) - xpForLevel(level) };
}
