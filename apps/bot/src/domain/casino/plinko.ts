import type { Random } from "./casino-rules.ts";

export const RISKS = ["low", "medium", "high"] as const;
export type Risk = (typeof RISKS)[number];

/** Rangées de chevilles : la bille part du haut, va à gauche ou à droite à chaque rangée et tombe dans l'une des 9 cases. */
export const ROWS = 8;
export const BINS = ROWS + 1;

/**
 * Multiples de la moitié gauche du tapis (de l'extrémité vers le centre) ; l'autre moitié est son miroir. Le centre est
 * le plus probable (70 chances sur 256) et le moins payé. Rendements théoriques : faible 96,2 %, moyen 96,6 %,
 * élevé 96,4 %. Le plus gros multiple (20 fois, en risque élevé) fixe le pire gain net du jeu.
 */
const HALF: Readonly<Record<Risk, readonly [number, number, number, number, number]>> = {
  low: [5.6, 2, 1.2, 0.9, 0.5],
  medium: [10, 3, 1.3, 0.7, 0.4],
  high: [20, 4, 1.7, 0.3, 0.2],
};

/** Les 9 multiples d'un niveau de risque, de gauche à droite. */
export function multiples(risk: Risk): readonly number[] {
  const half = HALF[risk];

  return [...half, ...half.slice(0, -1).reverse()];
}

/** Nombre de chemins vers chaque case : C(8, k) sur 256 chemins possibles. */
const PATHS = [1, 8, 28, 56, 70, 56, 28, 8, 1] as const;
const TOTAL_PATHS = 2 ** ROWS;

export const MAX_MULTIPLE = Math.max(...RISKS.flatMap((risk) => multiples(risk)));

export type PlinkoResult = Readonly<{ risk: Risk; path: readonly ("left" | "right")[]; bin: number; multiple: number; payout: number }>;

/** Gain arrondi à l'inférieur, au profit du casino. */
export const plinkoWinnings = (bet: number, multiple: number): number => Math.floor(bet * multiple);

/** La bille tombe : un tirage équitable par rangée, la case est le nombre de virages à droite. */
export function dropBall(random: Random, risk: Risk, bet: number): PlinkoResult {
  const path = Array.from({ length: ROWS }, () => (random() < 0.5 ? ("left" as const) : ("right" as const)));
  const bin = path.filter((turn) => turn === "right").length;
  const multiple = multiples(risk)[bin] ?? 0;

  return { risk, path, bin, multiple, payout: plinkoWinnings(bet, multiple) };
}

/** Rendement théorique d'un niveau de risque (avant arrondi) : multiples pondérés par leur probabilité. */
export function theoreticalReturn(risk: Risk): number {
  return multiples(risk).reduce((sum, multiple, bin) => sum + (multiple * (PATHS[bin] ?? 0)) / TOTAL_PATHS, 0);
}
