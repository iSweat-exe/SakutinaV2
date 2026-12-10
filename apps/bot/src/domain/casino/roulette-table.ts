import { colorOf } from "./roulette.ts";

/**
 * The cells of a shared roulette layout: the 37 numbers, the outside bets on the layout (colour, parity, halves) and
 * the dozens and columns. A player's slip is an amount per cell.
 */
export const OUTSIDE_KEYS = ["red", "black", "odd", "even", "low", "high", "d1", "d2", "d3", "c1", "c2", "c3"] as const;

export const BET_KEYS: ReadonlySet<string> = new Set([...Array.from({ length: 37 }, (_, n) => `n${n}`), ...OUTSIDE_KEYS]);

export type Slip = Readonly<Record<string, number>>;

/** Columns are numbered from the bottom row of the layout: column 1 holds 1, 4, 7... */
export function wins(key: string, pocket: number): boolean {
  if (key.startsWith("n")) return Number(key.slice(1)) === pocket;

  if (pocket === 0) return false;

  switch (key) {
    case "red":
    case "black":
      return colorOf(pocket) === key;
    case "odd":
      return pocket % 2 === 1;
    case "even":
      return pocket % 2 === 0;
    case "low":
      return pocket <= 18;
    case "high":
      return pocket >= 19;
    case "d1":
      return pocket <= 12;
    case "d2":
      return pocket >= 13 && pocket <= 24;
    case "d3":
      return pocket >= 25;
    case "c1":
      return pocket % 3 === 1;
    case "c2":
      return pocket % 3 === 2;
    case "c3":
      return pocket % 3 === 0;
    default:
      return false;
  }
}

/** Net gain multiple of a winning cell: 35 to 1 on a number, 2 to 1 on dozens and columns, 1 to 1 otherwise. */
export const multiplierOf = (key: string): number => (key.startsWith("n") ? 35 : key.startsWith("d") || key.startsWith("c") ? 2 : 1);

export type SlipError = "empty" | "bad_bet" | "bet_limits";

/** A slip is valid when every cell exists, every amount is a positive integer, and the total is within the limits. */
export function checkSlip(slip: Slip, limits: Readonly<{ min: number; max: number }>): SlipError | null {
  const entries = Object.entries(slip);

  if (entries.length === 0) return "empty";

  let total = 0;

  for (const [key, amount] of entries) {
    if (!BET_KEYS.has(key) || !Number.isSafeInteger(amount) || amount <= 0) return "bad_bet";

    total += amount;
  }

  return total < limits.min || total > limits.max ? "bet_limits" : null;
}

export const totalOf = (slip: Slip): number => Object.values(slip).reduce((sum, amount) => sum + amount, 0);

/** What comes back to the player (stakes of winning cells included) once the ball has landed. */
export function payoutOf(slip: Slip, pocket: number): number {
  let payout = 0;

  for (const [key, amount] of Object.entries(slip)) {
    if (wins(key, pocket)) payout += amount * (multiplierOf(key) + 1);
  }

  return payout;
}
