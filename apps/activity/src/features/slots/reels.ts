import type { SlotSymbol, SlotsSpin } from "@sakutina/activity-protocol";

export const SYMBOLS: readonly SlotSymbol[] = ["cherry", "lemon", "plum", "bell", "seven"];
export const NAMES: Readonly<Record<SlotSymbol, string>> = {
  cherry: "cerises",
  lemon: "citrons",
  plum: "prunes",
  bell: "cloches",
  seven: "sept",
};
/** Pay table order, best first. */
export const PAY_ORDER: readonly SlotSymbol[] = ["seven", "bell", "plum", "lemon", "cherry"];

/** When the reels stop (one after another), how long a near miss makes the last one wait, and the pause before the result shows. */
export type SpinTiming = Readonly<{ stops: readonly [number, number, number]; tease: number; settle: number }>;

/** A spin is over in about a second: the player is spamming a casino, not watching a film. */
export const NORMAL_TIMING: SpinTiming = { stops: [420, 700, 980], tease: 650, settle: 330 };
/** Turbo: the reels only have time to be seen, and a near miss is not milked. */
export const TURBO_TIMING: SpinTiming = { stops: [140, 240, 340], tease: 0, settle: 150 };

type Row = readonly [SlotSymbol, SlotSymbol, SlotSymbol];
export type Column = Readonly<{ cells: readonly SlotSymbol[]; fin: Row }>;
export type ReelState = "rest" | "spin" | "stop";
export type Tier = "none" | "small" | "big" | "jp";

const pick = (): SlotSymbol => SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)]!;

/**
 * Only the middle line is played, and the server draws it. The rows above and below are decoration: they are never
 * allowed to form three of a kind, so the screen cannot show a win that does not exist.
 */
function filler(): Row {
  for (;;) {
    const row: Row = [pick(), pick(), pick()];

    if (!(row[0] === row[1] && row[1] === row[2])) return row;
  }
}

/** Columns for a result: the middle row is the server's, the other two are filler that never completes a row. */
export function columnsFor(reels: SlotsSpin["reels"]): Column[] {
  const top = filler();
  const bottom = filler();

  return reels.map((symbol, index) => ({ cells: Array.from({ length: 15 }, pick), fin: [top[index]!, symbol, bottom[index]!] }));
}

const isTriple = (reels: SlotsSpin["reels"]): boolean => reels[0] === reels[1] && reels[1] === reels[2];

/** Cells of the middle line that make the spin pay, to light them up. */
export function winningCells(reels: SlotsSpin["reels"]): ReadonlySet<number> {
  if (isTriple(reels)) return new Set([0, 1, 2]);

  const cherries = reels.flatMap((symbol, index) => (symbol === "cherry" ? [index] : []));

  return cherries.length === 2 ? new Set(cherries) : new Set();
}

/** Two matching rare symbols and a third that differs: the last reel hesitates. */
export const isNearMiss = (reels: SlotsSpin["reels"]): boolean =>
  reels[0] === reels[1] && reels[2] !== reels[0] && (reels[0] === "seven" || reels[0] === "bell");

export const describe = (reels: SlotsSpin["reels"], jackpot: number): string => {
  if (jackpot > 0) return "JACKPOT";
  if (isTriple(reels)) return `3 ${NAMES[reels[0]]}`;

  return "2 cerises";
};

export const tierOf = (spin: SlotsSpin): Tier => {
  if (spin.jackpot > 0) return "jp";
  if (spin.payout <= 0) return "none";

  return spin.payout / spin.bet >= 10 ? "big" : "small";
};
