import { randomInt, type Random } from "./casino-rules.ts";

/**
 * La roue : vingt cases, chacune un multiple de la mise (mise comprise). 8 cases perdent tout, 4 rendent la moitié,
 * 2 rendent la mise, puis 1,5 fois (2 cases), 2 fois (2 cases), 3 fois et 5 fois (1 case chacune) : rendement
 * théorique de 95 %, pire gain net de 4 fois la mise. L'ordre est celui de la roue affichée, les grosses cases séparées.
 */
export const SEGMENTS: readonly number[] = [0, 2, 0, 0.5, 1, 0, 3, 0.5, 0, 1.5, 0, 5, 0.5, 1, 0, 2, 0.5, 0, 1.5, 0];

export const SEGMENT_COUNT = SEGMENTS.length;
/** Le plus gros multiple de la roue : ce que le compte du casino doit pouvoir couvrir (moins la mise). */
export const MAX_MULTIPLE = Math.max(...SEGMENTS);

export type WheelResult = Readonly<{ segment: number; multiple: number; payout: number }>;

/** Gain arrondi à l'inférieur, au profit du casino. */
export const wheelWinnings = (bet: number, multiple: number): number => Math.floor(bet * multiple);

export function spinWheel(random: Random, bet: number): WheelResult {
  const segment = randomInt(random, SEGMENT_COUNT);
  const multiple = SEGMENTS[segment] ?? 0;

  return { segment, multiple, payout: wheelWinnings(bet, multiple) };
}

/** Rendement théorique (avant arrondi) : la moyenne des multiples. */
export const theoreticalReturn = (): number => SEGMENTS.reduce((sum, multiple) => sum + multiple, 0) / SEGMENT_COUNT;
