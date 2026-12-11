import type { CardView } from "@sakutina/activity-protocol";
import { DENOMINATIONS, chipRing } from "@/shared/lib/colors.ts";

/** Blackjack total of the visible cards (aces count 11 until that would bust). */
export function totalOf(cards: readonly CardView[]): number {
  let total = 0;
  let aces = 0;

  for (const card of cards) {
    if (!card) continue;

    if (card.rank === "A") {
      total += 11;
      aces += 1;
    } else if ("JQK".includes(card.rank) || card.rank === "10") {
      total += 10;
    } else {
      total += Number(card.rank);
    }
  }

  while (total > 21 && aces > 0) {
    total -= 10;
    aces -= 1;
  }

  return total;
}

/** The chips piled on a betting spot: biggest denominations first, at most seven, all in `override` colour when the player wears one. */
export function chipStack(bet: number, override?: string): { color: string; ring: string; y: number }[] {
  let rest = bet;
  const colors: string[] = [];

  for (const [value, color] of DENOMINATIONS) {
    while (rest >= value && colors.length < 7) {
      colors.push(override ?? color);
      rest -= value;
    }
  }

  return colors.map((color, index) => ({ color, ring: chipRing(color), y: 12 + index * 5 }));
}
