import {
  dealerPlay,
  isBlackjack,
  isBust,
  outcomeOf,
  payoutOutcome,
  shuffledDeck,
  totalOf,
  type Card,
  type Hand,
  type Outcome,
} from "./blackjack.ts";
import type { Random } from "./casino-rules.ts";

/** Matches the participant limit configured for the Activity in the Discord developer portal. */
export const TABLE_SEATS = 4;

export type SeatStatus = "betting" | "ready" | "playing" | "stood" | "bust" | "blackjack";

export type Seat = Readonly<{
  memberId: string;
  /** Stake in play, doubled after a double down. 0 until the player has bet. */
  bet: number;
  hand: Hand;
  doubled: boolean;
  status: SeatStatus;
}>;

export type TablePhase = "betting" | "playing" | "finished";

/**
 * A shared blackjack table: every player plays their own hand against the same dealer, in seat order. Pure on
 * purpose (no clock, no database): the caller moves the coins using the amounts this module reports.
 */
export type Table = Readonly<{
  phase: TablePhase;
  seats: readonly Seat[];
  dealer: Hand;
  deck: readonly Card[];
  /** Index of the seat whose turn it is; `null` outside the playing phase. */
  turn: number | null;
}>;

export type SeatResult = Readonly<{ memberId: string; outcome: Outcome; bet: number; payout: number; net: number }>;

export type TableErrorCode = "full" | "seated" | "not_seated" | "wrong_phase" | "not_your_turn" | "cannot_double" | "no_bets" | "bad_bet";

export class TableError extends Error {
  constructor(readonly code: TableErrorCode) {
    super(code);
  }
}

export const emptyTable = (): Table => ({ phase: "betting", seats: [], dealer: [], deck: [], turn: null });

const seatIndex = (table: Table, memberId: string): number => table.seats.findIndex((seat) => seat.memberId === memberId);

const replaceSeat = (table: Table, index: number, seat: Seat): Table => ({
  ...table,
  seats: table.seats.map((current, i) => (i === index ? seat : current)),
});

function assertPhase(table: Table, phase: TablePhase): void {
  if (table.phase !== phase) {
    throw new TableError("wrong_phase");
  }
}

/** Sitting is only allowed between rounds so the deal in progress never changes. */
export function sit(table: Table, memberId: string): Table {
  assertPhase(table, "betting");

  if (seatIndex(table, memberId) >= 0) {
    throw new TableError("seated");
  }

  if (table.seats.length >= TABLE_SEATS) {
    throw new TableError("full");
  }

  return { ...table, seats: [...table.seats, { memberId, bet: 0, hand: [], doubled: false, status: "betting" }] };
}

/** Leaving is only allowed between rounds; during a round the caller plays the hand out instead. */
export function leave(table: Table, memberId: string): Table {
  assertPhase(table, "betting");

  if (seatIndex(table, memberId) < 0) {
    throw new TableError("not_seated");
  }

  return { ...table, seats: table.seats.filter((seat) => seat.memberId !== memberId) };
}

/** Limits and the actual debit are the caller's job: this only records a bet that has already been accepted. */
export function placeBet(table: Table, memberId: string, bet: number): Table {
  assertPhase(table, "betting");
  const index = seatIndex(table, memberId);

  if (index < 0) {
    throw new TableError("not_seated");
  }

  if (!Number.isSafeInteger(bet) || bet <= 0) {
    throw new TableError("bad_bet");
  }

  return replaceSeat(table, index, { ...table.seats[index]!, bet, status: "ready" });
}

export const everyoneReady = (table: Table): boolean => table.seats.length > 0 && table.seats.every((seat) => seat.status === "ready");

function nextToAct(seats: readonly Seat[], from: number): number | null {
  const index = seats.findIndex((seat, i) => i >= from && seat.status === "playing");

  return index < 0 ? null : index;
}

export const startRound = (table: Table, random: Random): Table => startRoundWithDeck(table, shuffledDeck(random));

/**
 * Deals two cards to every seat that bet, then two to the dealer; seats without a bet watch. As in the solo game, a
 * natural blackjack (player or dealer) settles the hand at the deal. The deck is a parameter only so tests can stack
 * it: production always passes a shuffled one.
 */
export function startRoundWithDeck(table: Table, deck: readonly Card[]): Table {
  assertPhase(table, "betting");
  const bettors = table.seats.filter((seat) => seat.status === "ready");

  if (bettors.length === 0) {
    throw new TableError("no_bets");
  }

  let cursor = 0;
  const draw = (): Card => deck[cursor++]!;
  const hands = new Map<string, Card[]>(bettors.map((seat) => [seat.memberId, []]));

  for (let pass = 0; pass < 2; pass++) {
    for (const seat of bettors) {
      hands.get(seat.memberId)!.push(draw());
    }
  }

  const dealer = [draw(), draw()];
  const dealerNatural = isBlackjack(dealer);

  const seats = table.seats.map((seat): Seat => {
    const hand = hands.get(seat.memberId);

    if (!hand) {
      return { ...seat, bet: 0, hand: [], doubled: false, status: "betting" };
    }

    const status: SeatStatus = isBlackjack(hand) ? "blackjack" : dealerNatural ? "stood" : "playing";

    return { ...seat, hand, doubled: false, status };
  });

  const turn = dealerNatural ? null : nextToAct(seats, 0);

  return { phase: turn === null ? "finished" : "playing", seats, dealer, deck: deck.slice(cursor), turn };
}

function assertTurn(table: Table, memberId: string): number {
  assertPhase(table, "playing");
  const index = seatIndex(table, memberId);

  if (index < 0) {
    throw new TableError("not_seated");
  }

  if (table.turn !== index) {
    throw new TableError("not_your_turn");
  }

  return index;
}

function advance(table: Table, from: number): Table {
  const turn = nextToAct(table.seats, from + 1);

  return turn === null ? { ...table, phase: "finished", turn: null } : { ...table, turn };
}

function drawFrom(table: Table): readonly [Card, readonly Card[]] {
  const [card, ...deck] = table.deck;

  if (!card) {
    throw new Error("Deck is empty");
  }

  return [card, deck];
}

export function hit(table: Table, memberId: string): Table {
  const index = assertTurn(table, memberId);
  const [card, deck] = drawFrom(table);
  const seat = table.seats[index]!;
  const hand = [...seat.hand, card];
  const status: SeatStatus = isBust(hand) ? "bust" : totalOf(hand).total === 21 ? "stood" : "playing";
  const next = replaceSeat({ ...table, deck }, index, { ...seat, hand, status });

  return status === "playing" ? next : advance(next, index);
}

export function stand(table: Table, memberId: string): Table {
  const index = assertTurn(table, memberId);

  return advance(replaceSeat(table, index, { ...table.seats[index]!, status: "stood" }), index);
}

/** A double down is only offered on the first two cards, during the player's own turn. */
export function canDoubleSeat(table: Table, memberId: string): boolean {
  const index = seatIndex(table, memberId);
  const seat = table.seats[index];

  return table.phase === "playing" && table.turn === index && seat?.status === "playing" && seat.hand.length === 2 && !seat.doubled;
}

/** The caller debits the second stake before calling this. */
export function doubleDown(table: Table, memberId: string): Table {
  const index = assertTurn(table, memberId);

  if (!canDoubleSeat(table, memberId)) {
    throw new TableError("cannot_double");
  }

  const [card, deck] = drawFrom(table);
  const seat = table.seats[index]!;
  const hand = [...seat.hand, card];
  const next = replaceSeat({ ...table, deck }, index, {
    ...seat,
    hand,
    bet: seat.bet * 2,
    doubled: true,
    status: isBust(hand) ? "bust" : "stood",
  });

  return advance(next, index);
}

/** The dealer only plays if at least one hand is left to beat and they have no blackjack of their own. */
export function playDealer(table: Table): Table {
  assertPhase(table, "finished");

  if (!table.seats.some((seat) => seat.status === "stood") || isBlackjack(table.dealer)) {
    return table;
  }

  const played = dealerPlay({ deck: table.deck, dealer: table.dealer, player: [], bet: 0, doubled: false });

  return { ...table, dealer: played.dealer, deck: played.deck };
}

/** Same payouts as the solo game, per seat that bet; `payout` includes the stake. */
export function settle(table: Table): readonly SeatResult[] {
  assertPhase(table, "finished");

  return table.seats
    .filter((seat) => seat.hand.length > 0)
    .map((seat) => {
      const outcome = outcomeOf({ deck: [], player: seat.hand, dealer: table.dealer, bet: seat.bet, doubled: seat.doubled });
      const payout = payoutOutcome(outcome, seat.bet);

      return { memberId: seat.memberId, outcome, bet: seat.bet, payout, net: payout - seat.bet };
    });
}

export function nextRound(table: Table): Table {
  assertPhase(table, "finished");

  return {
    phase: "betting",
    seats: table.seats.map((seat) => ({ memberId: seat.memberId, bet: 0, hand: [], doubled: false, status: "betting" })),
    dealer: [],
    deck: [],
    turn: null,
  };
}
