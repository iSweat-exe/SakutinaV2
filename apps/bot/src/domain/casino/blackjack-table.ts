import {
  canDouble,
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
  type Round,
} from "./blackjack.ts";
import type { Random } from "./casino-rules.ts";

/** Places à une table : alignée sur le nombre maximal de participants réglé dans le portail Discord. */
export const TABLE_SEATS = 5;

export type SeatStatus = "betting" | "ready" | "playing" | "stood" | "bust" | "blackjack";

export type Seat = Readonly<{
  memberId: string;
  /** Mise engagée ; doublée après un « double ». 0 tant que le joueur n'a pas misé. */
  bet: number;
  hand: Hand;
  doubled: boolean;
  status: SeatStatus;
}>;

export type TablePhase = "betting" | "playing" | "finished";

/**
 * Une table de blackjack partagée : chaque joueur joue sa propre main contre le même croupier, à tour de rôle. Pur :
 * aucune horloge, aucune base ; l'argent est prélevé et versé par l'appelant avec les montants que ce module donne.
 */
export type Table = Readonly<{
  phase: TablePhase;
  seats: readonly Seat[];
  dealer: Hand;
  deck: readonly Card[];
  /** Index du siège dont c'est le tour ; `null` hors de la phase de jeu. */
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

/** Un joueur s'assoit ; seulement entre deux manches, pour ne pas changer la donne en cours. */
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

/** Un joueur se lève entre deux manches ; en cours de manche, c'est à l'appelant de jouer sa main d'office. */
export function leave(table: Table, memberId: string): Table {
  assertPhase(table, "betting");

  if (seatIndex(table, memberId) < 0) {
    throw new TableError("not_seated");
  }

  return { ...table, seats: table.seats.filter((seat) => seat.memberId !== memberId) };
}

/** Le joueur engage sa mise ; l'appelant a validé les limites et prélevé les pièces avant d'appeler. */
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

/** Tous les joueurs assis ont-ils misé ? La manche peut alors démarrer sans attendre. */
export const everyoneReady = (table: Table): boolean => table.seats.length > 0 && table.seats.every((seat) => seat.status === "ready");

/** Premier siège à partir de `from` qui peut encore agir ; `null` quand le tour passe au croupier. */
function nextToAct(seats: readonly Seat[], from: number): number | null {
  const index = seats.findIndex((seat, i) => i >= from && seat.status === "playing");

  return index < 0 ? null : index;
}

/** Distribue avec un jeu mélangé au hasard. */
export const startRound = (table: Table, random: Random): Table => startRoundWithDeck(table, shuffledDeck(random));

/**
 * Distribue : deux cartes à chaque joueur ayant misé, puis deux au croupier. Les sièges sans mise regardent. Un
 * blackjack naturel du joueur ou du croupier décide la main dès la donne, comme au solo. Le jeu est un paramètre
 * pour que les tests puissent le truquer ; en production, il vient toujours de `shuffledDeck`.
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

/** Passe la main au joueur suivant, ou clôt la manche quand plus personne ne peut agir. */
function advance(table: Table, from: number): Table {
  const turn = nextToAct(table.seats, from + 1);

  return turn === null ? { ...table, phase: "finished", turn: null } : { ...table, turn };
}

function drawFrom(table: Table): readonly [Card, readonly Card[]] {
  const [card, ...deck] = table.deck;

  if (!card) {
    throw new Error("Le jeu est vide");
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

/** « Doubler » : permis avec les deux premières cartes, pendant son tour ; l'appelant prélève une seconde mise. */
export function canDoubleSeat(table: Table, memberId: string): boolean {
  const index = seatIndex(table, memberId);
  const seat = table.seats[index];

  return table.phase === "playing" && table.turn === index && seat?.status === "playing" && canDouble({ player: seat.hand, doubled: seat.doubled } as Round);
}

export function doubleDown(table: Table, memberId: string): Table {
  const index = assertTurn(table, memberId);

  if (!canDoubleSeat(table, memberId)) {
    throw new TableError("cannot_double");
  }

  const [card, deck] = drawFrom(table);
  const seat = table.seats[index]!;
  const hand = [...seat.hand, card];
  const next = replaceSeat({ ...table, deck }, index, { ...seat, hand, bet: seat.bet * 2, doubled: true, status: isBust(hand) ? "bust" : "stood" });

  return advance(next, index);
}

/**
 * Le croupier joue seulement s'il reste une main à battre : ni toutes dépassées, ni toutes en blackjack, et il n'a
 * pas lui-même de blackjack. À appeler quand la phase est « finished », avant le règlement.
 */
export function playDealer(table: Table): Table {
  assertPhase(table, "finished");

  if (!table.seats.some((seat) => seat.status === "stood") || isBlackjack(table.dealer)) {
    return table;
  }

  const played = dealerPlay({ deck: table.deck, dealer: table.dealer, player: [], bet: 0, doubled: false });

  return { ...table, dealer: played.dealer, deck: played.deck };
}

/** Issue de chaque joueur ayant misé et ce qui lui est versé (mise comprise) : mêmes barèmes qu'au solo. */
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

/** Nouvelle manche : mêmes joueurs, mains et mises effacées. */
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
