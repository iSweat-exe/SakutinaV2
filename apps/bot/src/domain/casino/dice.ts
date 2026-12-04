import { randomInt, type Random } from "./casino-rules.ts";

export const DICE_SIDES = ["under", "over"] as const;
export type DiceSide = (typeof DICE_SIDES)[number];

/** Chance de gagner choisie par le joueur, en pourcents : de quoi viser gros ou jouer sûr, jamais un tirage presque certain. */
export const MIN_CHANCE = 10;
export const MAX_CHANCE = 90;

/** Rendement théorique : le gain est le multiple équitable (100 / chance) réduit à 97 %, soit 3 % de marge pour le casino. */
export const RETURN_PERCENT = 97;

export const isValidChance = (chance: number): boolean => Number.isInteger(chance) && chance >= MIN_CHANCE && chance <= MAX_CHANCE;

export type DiceResult = Readonly<{ roll: number; side: DiceSide; chance: number; won: boolean; payout: number }>;

/** Ce que paie une victoire (mise comprise), arrondi à l'inférieur au profit du casino. */
export const diceWinnings = (bet: number, chance: number): number => Math.floor((bet * RETURN_PERCENT) / chance);

/**
 * Dé de 1 à 100. « Moins » gagne si le dé tombe sur `chance` ou moins ; « plus » s'il tombe sur plus de `100 − chance` :
 * dans les deux cas `chance` % de victoires. Le gain est inversement proportionnel à la chance (10 % paie 9,7 fois la
 * mise, 90 % paie 1,07 fois).
 */
export function rollDice(random: Random, side: DiceSide, chance: number, bet: number): DiceResult {
  const roll = randomInt(random, 100) + 1;
  const won = side === "under" ? roll <= chance : roll > 100 - chance;

  return { roll, side, chance, won, payout: won ? diceWinnings(bet, chance) : 0 };
}

/** Rendement théorique pour une chance donnée (avant l'arrondi à l'inférieur du gain). */
export const theoreticalReturn = (chance: number): number => (chance / 100) * (RETURN_PERCENT / chance);
