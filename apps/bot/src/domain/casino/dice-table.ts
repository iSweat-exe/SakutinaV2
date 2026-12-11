import { randomInt, type Random } from "./casino-rules.ts";

/**
 * Two six-sided dice thrown once for the whole table; every player bets against the casino on the same throw. A slip is
 * an amount per spot. Payouts are in tenths so that no float ever decides a payment, and are rounded down (in the
 * casino's favour): the edge of every spot stays between 4 % and 6 %, never below 3 %.
 */
export type DiceSpot = Readonly<{
  id: string;
  /** Total return of a win in tenths of the stake, stake included (23 = x2.3). */
  mult10: number;
  /** Ways to win out of the 36 throws. */
  ways: number;
  wins: (dice: Throw) => boolean;
}>;

export type Throw = readonly [number, number];

const total = ([a, b]: Throw): number => a + b;

const totalSpot = (value: number, mult10: number, ways: number): DiceSpot => ({
  id: `t${value}`,
  mult10,
  ways,
  wins: (dice) => total(dice) === value,
});

export const SPOTS: readonly DiceSpot[] = [
  { id: "under", mult10: 23, ways: 15, wins: (dice) => total(dice) < 7 },
  { id: "seven", mult10: 57, ways: 6, wins: (dice) => total(dice) === 7 },
  { id: "over", mult10: 23, ways: 15, wins: (dice) => total(dice) > 7 },
  { id: "double", mult10: 57, ways: 6, wins: ([a, b]) => a === b },
  totalSpot(2, 340, 1),
  totalSpot(3, 170, 2),
  totalSpot(4, 114, 3),
  totalSpot(5, 86, 4),
  totalSpot(6, 68, 5),
  totalSpot(8, 68, 5),
  totalSpot(9, 86, 4),
  totalSpot(10, 114, 3),
  totalSpot(11, 170, 2),
  totalSpot(12, 340, 1),
];

export const SPOT_BY_ID: ReadonlyMap<string, DiceSpot> = new Map(SPOTS.map((spot) => [spot.id, spot]));

/** Most a single spot can pay back (stake included), and the most the whole table can win from the casino on one throw. */
export const MAX_SPOT_PAYOUT = 2_000;
export const MAX_SPOT_BET = 200;
export const MAX_TABLE_EXPOSURE = 8_000;

/** House edge of one spot: 1 - P(win) x multiplier. */
export const edgeOf = (spot: DiceSpot): number => 1 - (spot.ways / 36) * (spot.mult10 / 10);

/** Mean edge over the layout, for the header of the screen. */
export const averageEdge = (): number => SPOTS.reduce((sum, spot) => sum + edgeOf(spot), 0) / SPOTS.length;

/** A spot never takes a stake that could pay more than `MAX_SPOT_PAYOUT`, in steps of 5. */
export function spotMax(spot: DiceSpot): number {
  return Math.min(MAX_SPOT_BET, Math.floor(Math.floor((MAX_SPOT_PAYOUT * 10) / spot.mult10) / 5) * 5);
}

export type Slip = Readonly<Record<string, number>>;

export type SlipError = "empty" | "bad_bet" | "bet_limits";

export function checkSlip(slip: Slip, limits: Readonly<{ min: number; max: number }>): SlipError | null {
  const entries = Object.entries(slip);

  if (entries.length === 0) return "empty";

  let sum = 0;

  for (const [id, amount] of entries) {
    const spot = SPOT_BY_ID.get(id);

    if (!spot || !Number.isSafeInteger(amount) || amount <= 0) return "bad_bet";
    if (amount > spotMax(spot)) return "bet_limits";

    sum += amount;
  }

  return sum < limits.min || sum > limits.max ? "bet_limits" : null;
}

export const totalOf = (slip: Slip): number => Object.values(slip).reduce((sum, amount) => sum + amount, 0);

/** What comes back to the player (stakes of winning spots included) for a throw. */
export function payoutOf(slip: Slip, dice: Throw): number {
  let payout = 0;

  for (const [id, amount] of Object.entries(slip)) {
    const spot = SPOT_BY_ID.get(id);

    if (spot?.wins(dice)) payout += Math.floor((amount * spot.mult10) / 10);
  }

  return payout;
}

const THROWS: readonly Throw[] = Array.from({ length: 36 }, (_, i) => [Math.floor(i / 6) + 1, (i % 6) + 1] as const);

/** The most the casino can lose on one throw to these slips (what it must be able to cover). */
export function exposureOf(slips: readonly Slip[]): number {
  const staked = slips.reduce((sum, slip) => sum + totalOf(slip), 0);

  return Math.max(0, ...THROWS.map((dice) => slips.reduce((sum, slip) => sum + payoutOf(slip, dice), 0) - staked));
}

/** The worst net gain of one slip, as a multiple of its stake: what the casino's account is checked against. */
export function worstMultiple(slip: Slip): number {
  const stake = totalOf(slip);

  return Math.max(1, Math.ceil(exposureOf([slip]) / stake));
}

export function throwDice(random: Random): Throw {
  return [randomInt(random, 6) + 1, randomInt(random, 6) + 1];
}
