import { randomInt, type Random } from "./casino-rules.ts";

/** Ranks run from 2 to 14 (the ace); an ace also plays low in the wheel (A-2-3-4-5). */
export type PokerCard = Readonly<{ rank: number; suit: 0 | 1 | 2 | 3 }>;

export const POKER_SUITS = ["♠", "♥", "♦", "♣"] as const;

/** A shuffled 52-card deck (Fisher-Yates over an injected random source). */
export function pokerDeck(random: Random): PokerCard[] {
  const deck: PokerCard[] = [];

  for (let suit = 0; suit < 4; suit++) {
    for (let rank = 2; rank <= 14; rank++) deck.push({ rank, suit: suit as PokerCard["suit"] });
  }

  for (let i = deck.length - 1; i > 0; i--) {
    const j = randomInt(random, i + 1);
    const swap = deck[i]!;

    deck[i] = deck[j]!;
    deck[j] = swap;
  }

  return deck;
}

export const HAND_CATEGORIES = [
  "high_card",
  "pair",
  "two_pair",
  "trips",
  "straight",
  "flush",
  "full_house",
  "quads",
  "straight_flush",
] as const;

/** `[category, ...tiebreakers]`: two scores compare element by element, the larger wins. */
export type HandScore = readonly number[];

export function scoreFive(cards: readonly PokerCard[]): HandScore {
  const ranks = cards.map((card) => card.rank).sort((a, b) => b - a);
  const flush = cards.every((card) => card.suit === cards[0]!.suit);
  const counts = new Map<number, number>();

  for (const rank of ranks) counts.set(rank, (counts.get(rank) ?? 0) + 1);

  const groups = [...counts].map(([rank, count]) => [count, rank] as const).sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  let straight = false;
  let high = ranks[0]!;

  if (groups.length === 5) {
    if (ranks[0]! - ranks[4]! === 4) {
      straight = true;
    } else if (ranks[0] === 14 && ranks[1] === 5 && ranks[4] === 2) {
      // The wheel: the ace counts as 1, so the hand is five-high.
      straight = true;
      high = 5;
    }
  }

  const [first, second, third, fourth] = groups;

  if (straight && flush) return [8, high];
  if (first![0] === 4) return [7, first![1], second![1]];
  if (first![0] === 3 && second![0] === 2) return [6, first![1], second![1]];
  if (flush) return [5, ...ranks];
  if (straight) return [4, high];
  if (first![0] === 3) return [3, first![1], second![1], third![1]];
  if (first![0] === 2 && second![0] === 2) return [2, first![1], second![1], third![1]];
  if (first![0] === 2) return [1, first![1], second![1], third![1], fourth![1]];

  return [0, ...ranks];
}

export function compareScores(a: HandScore, b: HandScore): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const difference = (a[i] ?? 0) - (b[i] ?? 0);

    if (difference !== 0) return difference;
  }

  return 0;
}

/** The best five-card hand among five to seven cards. */
export function bestScore(cards: readonly PokerCard[]): HandScore {
  let best: HandScore | null = null;
  const pick: PokerCard[] = [];

  const walk = (start: number): void => {
    if (pick.length === 5) {
      const score = scoreFive(pick);

      if (best === null || compareScores(score, best) > 0) best = score;

      return;
    }

    for (let i = start; i < cards.length; i++) {
      pick.push(cards[i]!);
      walk(i + 1);
      pick.pop();
    }
  };

  walk(0);

  return best ?? [0];
}
