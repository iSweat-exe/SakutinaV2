import { pokerDeck, bestScore, compareScores, type PokerCard } from "./poker.ts";
import type { Random } from "./casino-rules.ts";

/** Win pays 19/10 of the stake (stake included): with ties refunded the house keeps about 5 % over the long run. */
export const VERSUS_WIN_TENTHS = 19;

export type VersusOutcome = "win" | "tie" | "lose";

export type VersusResult = Readonly<{
  player: readonly [PokerCard, PokerCard];
  bank: readonly [PokerCard, PokerCard];
  board: readonly PokerCard[];
  playerScore: readonly number[];
  bankScore: readonly number[];
  outcome: VersusOutcome;
  payout: number;
}>;

export const versusPayout = (bet: number, outcome: VersusOutcome): number =>
  outcome === "win" ? Math.floor((bet * VERSUS_WIN_TENTHS) / 10) : outcome === "tie" ? bet : 0;

/** One hold'em showdown against the bank: two hole cards each, five shared cards, best five of seven. */
export function playVersus(random: Random, bet: number): VersusResult {
  const deck = pokerDeck(random);
  const player = [deck[0]!, deck[1]!] as const;
  const bank = [deck[2]!, deck[3]!] as const;
  const board = deck.slice(4, 9);
  const playerScore = bestScore([...player, ...board]);
  const bankScore = bestScore([...bank, ...board]);
  const order = compareScores(playerScore, bankScore);
  const outcome: VersusOutcome = order > 0 ? "win" : order < 0 ? "lose" : "tie";

  return { player, bank, board, playerScore, bankScore, outcome, payout: versusPayout(bet, outcome) };
}
