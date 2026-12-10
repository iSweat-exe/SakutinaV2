import { totalOf, type Card } from "@/domain/casino/blackjack.ts";
import { settle, type Table } from "@/domain/casino/blackjack-table.ts";
import type { CardView, SeatView, TableView } from "@sakutina/activity-protocol";

const view = (card: Card): CardView => ({ rank: card.rank, suit: card.suit });

/**
 * What one player is allowed to see of a table. The remaining deck never leaves the server, and the dealer's second
 * card stays hidden while the round runs (a dealer blackjack ends the round at the deal, so it is never hidden then).
 */
export type ViewContext = Readonly<{
  names: ReadonlyMap<string, string>;
  balances?: ReadonlyMap<string, number>;
  balance: number | null;
  limits: Readonly<{ min: number; max: number }>;
  round?: number;
  deadline?: TableView["deadline"];
  bench?: TableView["bench"];
  level?: TableView["level"];
  ranking?: TableView["ranking"];
}>;

export function tableViewFor(table: Table, memberId: string, context: ViewContext): TableView {
  const finished = table.phase === "finished";
  const results = finished ? new Map(settle(table).map((result) => [result.memberId, result])) : new Map();
  const hideSecond = !finished && table.dealer.length > 1;

  const seats = table.seats.map((seat): SeatView => {
    const result = results.get(seat.memberId);

    return {
      memberId: seat.memberId,
      name: context.names.get(seat.memberId) ?? "Joueur",
      wallet: context.balances?.get(seat.memberId) ?? null,
      bet: seat.bet,
      hand: seat.hand.map(view),
      total: seat.hand.length > 0 ? totalOf(seat.hand).total : null,
      status: seat.status,
      outcome: result?.outcome ?? null,
      net: result?.net ?? null,
    };
  });

  const dealer: CardView[] = table.dealer.map((card, index) => (hideSecond && index === 1 ? null : view(card)));

  return {
    phase: table.phase,
    seats,
    dealer,
    dealerTotal: table.dealer.length === 0 ? null : hideSecond ? totalOf(table.dealer.slice(0, 1)).total : totalOf(table.dealer).total,
    turn: table.turn === null ? null : (table.seats[table.turn]?.memberId ?? null),
    you: memberId,
    balance: context.balance,
    limits: context.limits,
    round: context.round ?? 1,
    deadline: context.deadline ?? null,
    bench: context.bench ?? [],
    level: context.level ?? null,
    ranking: context.ranking ?? [],
  };
}
