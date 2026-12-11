import type { CardView, PokerHandRank, PokerLast } from "@sakutina/activity-protocol";

const PLURAL: Readonly<Record<number, string>> = { 11: "Valets", 12: "Dames", 13: "Rois", 14: "As" };
const SINGLE: Readonly<Record<number, string>> = { 11: "Valet", 12: "Dame", 13: "Roi", 14: "As" };
const rankName = (rank: number, plural: boolean): string => (plural ? PLURAL : SINGLE)[rank] ?? String(rank);

/** « Paire de Rois », « Quinte flush »…: the hand the server rated, in French. */
export function handName({ category, high }: PokerHandRank): string {
  switch (category) {
    case 0:
      return `Carte haute ${rankName(high, false)}`;
    case 1:
      return `Paire de ${rankName(high, true)}`;
    case 2:
      return "Double paire";
    case 3:
      return `Brelan de ${rankName(high, true)}`;
    case 4:
      return "Quinte";
    case 5:
      return "Couleur";
    case 6:
      return "Full";
    case 7:
      return `Carré de ${rankName(high, true)}`;
    default:
      return "Quinte flush";
  }
}

const VALUE: Readonly<Record<string, number>> = { J: 11, Q: 12, K: 13, A: 14 };
const valueOf = (card: NonNullable<CardView>): number => VALUE[card.rank] ?? Number(card.rank);

/** What the hand is worth before the flop, from the two hole cards. */
export function preflopHint(cards: readonly CardView[]): string | null {
  const [a, b] = cards;

  if (!a || !b) return null;
  if (a.rank === b.rank) return `paire de ${rankName(valueOf(a), true).toLowerCase()}`;

  const [high, low] = valueOf(a) >= valueOf(b) ? [a, b] : [b, a];

  return `${high.rank} ${low.rank}${a.suit === b.suit ? " assorties" : ""}`;
}

/** The small tag above a seat: what the player just did. */
export function actionTag(last: PokerLast | null): string {
  if (!last) return "";

  switch (last.action) {
    case "fold":
      return "Couché";
    case "check":
      return "Check";
    case "call":
      return `Suit ${last.amount}`;
    case "bet":
      return `Mise ${last.amount}`;
    case "raise":
      return `Relance ${last.amount}`;
    case "allin":
      return "All-in";
    case "sb":
      return "SB";
    default:
      return "BB";
  }
}
