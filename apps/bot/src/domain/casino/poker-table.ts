import { bestScore, compareScores, type HandScore, type PokerCard } from "./poker.ts";

/** Fixed table of the Activity: blinds, buy-in range (20 to 100 big blinds) and the rake. */
export const SMALL_BLIND = 5;
export const BIG_BLIND = 10;
export const BUY_IN_MIN = 20 * BIG_BLIND;
export const BUY_IN_MAX = 100 * BIG_BLIND;
export const MAX_SEATS = 6;
export const MIN_SEATS = 2;
/** The house takes 5 % of a pot that saw a flop, never more than 3 big blinds. Nothing else is ever taken. */
export const RAKE_PERCENT = 5;
export const RAKE_CAP = 3 * BIG_BLIND;

export type PokerErrorCode = "not_your_turn" | "bad_bet" | "wrong_phase";

export class PokerError extends Error {
  constructor(readonly code: PokerErrorCode) {
    super(code);
  }
}

export type PokerAction = Readonly<{ type: "fold" }> | Readonly<{ type: "call" }> | Readonly<{ type: "raise"; to: number }>;

export type LastAction = Readonly<{ action: "fold" | "check" | "call" | "bet" | "raise" | "allin" | "sb" | "bb"; amount: number }>;

export type HandSeat = Readonly<{
  memberId: string;
  /** Chips behind, not counting what is already in the pot. */
  stack: number;
  /** Chips put in during the current betting round. */
  bet: number;
  /** Chips put in during the whole hand. */
  total: number;
  cards: readonly PokerCard[];
  folded: boolean;
  allIn: boolean;
  /** Has acted since the last raise (a raise gives everyone else the action again). */
  acted: boolean;
  last: LastAction | null;
}>;

export type Street = "pre" | "flop" | "turn" | "river";

/**
 * `betting`: someone must act. `between`: the round is closed, the table waits for `nextStreet` (the room paces it so
 * the cards can be shown one street at a time, even when everyone is all-in). `done`: the pot is paid.
 */
export type HandStatus = "betting" | "between" | "done";

export type HandResult = Readonly<{
  showdown: boolean;
  rake: number;
  /** Chips each winner takes from the pots (uncalled chips handed back are not counted). */
  won: Readonly<Record<string, number>>;
  scores: Readonly<Record<string, HandScore>>;
}>;

export type PokerHand = Readonly<{
  seats: readonly HandSeat[];
  board: readonly PokerCard[];
  /** The rest of the deck: it never leaves the server. */
  deck: readonly PokerCard[];
  street: Street;
  status: HandStatus;
  /** Index of the dealer button in `seats`. */
  dealer: number;
  currentBet: number;
  minRaise: number;
  /** Index of the seat that must act; `null` unless `betting`. */
  turn: number | null;
  result: HandResult | null;
}>;

type Seat = { -readonly [K in keyof HandSeat]: HandSeat[K] };
type Draft = { -readonly [K in keyof PokerHand]: PokerHand[K] } & { seats: Seat[] };

const draftOf = (hand: PokerHand): Draft => ({ ...hand, seats: hand.seats.map((seat) => ({ ...seat })) });

const canAct = (seat: HandSeat): boolean => !seat.folded && !seat.allIn;

/** First seat after `from` (cyclic, `from` itself last) satisfying `test`; -1 when none does. */
function nextWhere(seats: readonly HandSeat[], from: number, test: (seat: HandSeat) => boolean): number {
  for (let step = 1; step <= seats.length; step++) {
    const index = (from + step) % seats.length;

    if (test(seats[index]!)) return index;
  }

  return -1;
}

const needsAction = (seat: HandSeat, currentBet: number): boolean => canAct(seat) && (!seat.acted || seat.bet < currentBet);

function put(seat: Seat, amount: number): number {
  const paid = Math.min(amount, seat.stack);

  seat.stack -= paid;
  seat.bet += paid;
  seat.total += paid;

  if (seat.stack === 0) seat.allIn = true;

  return paid;
}

/**
 * Deals a hand. `players` are the seated members who still have chips (2 to 6, in seat order) and `dealer` indexes
 * the button among them. Heads-up, the button posts the small blind and acts first before the flop.
 */
export function startHand(
  input: Readonly<{ players: readonly Readonly<{ memberId: string; stack: number }>[]; dealer: number; deck: readonly PokerCard[] }>,
): PokerHand {
  const { players } = input;

  if (players.length < MIN_SEATS || players.length > MAX_SEATS) throw new PokerError("wrong_phase");

  const deck = [...input.deck];
  const seats: Seat[] = players.map((player) => ({
    memberId: player.memberId,
    stack: player.stack,
    bet: 0,
    total: 0,
    cards: [],
    folded: false,
    allIn: false,
    acted: false,
    last: null,
  }));

  // Two rounds of one card each, like at a real table.
  for (let round = 0; round < 2; round++) {
    for (const seat of seats) seat.cards = [...seat.cards, deck.pop()!];
  }

  const headsUp = seats.length === 2;
  const small = headsUp ? input.dealer : (input.dealer + 1) % seats.length;
  const big = (small + 1) % seats.length;

  seats[small]!.last = { action: "sb", amount: put(seats[small]!, SMALL_BLIND) };
  seats[big]!.last = { action: "bb", amount: put(seats[big]!, BIG_BLIND) };

  const hand: Draft = {
    seats,
    board: [],
    deck,
    street: "pre",
    status: "betting",
    dealer: input.dealer,
    currentBet: BIG_BLIND,
    minRaise: BIG_BLIND,
    turn: null,
    result: null,
  };

  // Before the flop the first to act is the button heads-up, otherwise the seat after the big blind.
  return progress(hand, headsUp ? (small + seats.length - 1) % seats.length : big);
}

/** What the player on turn may do. `null` for anyone else. */
export type TurnOptions = Readonly<{ toCall: number; canRaise: boolean; minTo: number; maxTo: number }>;

export function optionsOf(hand: PokerHand, memberId: string): TurnOptions | null {
  if (hand.status !== "betting" || hand.turn === null) return null;

  const seat = hand.seats[hand.turn]!;

  if (seat.memberId !== memberId) return null;

  const maxTo = seat.bet + seat.stack;
  const someoneToCall = hand.seats.some((other) => other !== seat && canAct(other));

  return {
    toCall: Math.min(hand.currentBet - seat.bet, seat.stack),
    canRaise: maxTo > hand.currentBet && someoneToCall,
    minTo: Math.min(hand.currentBet + hand.minRaise, maxTo),
    maxTo,
  };
}

export function applyAction(hand: PokerHand, memberId: string, action: PokerAction): PokerHand {
  const options = optionsOf(hand, memberId);

  if (!options) throw new PokerError(hand.status === "betting" ? "not_your_turn" : "wrong_phase");

  const next = draftOf(hand);
  const index = next.turn!;
  const seat = next.seats[index]!;

  if (action.type === "fold") {
    seat.folded = true;
    seat.last = { action: "fold", amount: 0 };
  } else if (action.type === "call") {
    const paid = put(seat, options.toCall);

    seat.last = seat.allIn ? { action: "allin", amount: seat.bet } : { action: paid > 0 ? "call" : "check", amount: paid };
  } else {
    const { to } = action;

    if (!options.canRaise || !Number.isSafeInteger(to) || (to < options.minTo && to < options.maxTo)) throw new PokerError("bad_bet");

    const target = Math.min(to, options.maxTo);
    const opening = next.currentBet === 0;
    const increment = target - next.currentBet;

    put(seat, target - seat.bet);

    if (increment >= next.minRaise) {
      next.minRaise = increment;

      // A full raise gives the action back to everyone; a short all-in only obliges them to call the difference.
      for (const other of next.seats) {
        if (other !== seat && canAct(other)) other.acted = false;
      }
    }

    next.currentBet = seat.bet;
    seat.last = seat.allIn ? { action: "allin", amount: seat.bet } : { action: opening ? "bet" : "raise", amount: seat.bet };
  }

  seat.acted = true;
  next.turn = null;

  return progress(next, index);
}

/** A player who leaves or drops: they fold now, on turn or not. */
export function forceFold(hand: PokerHand, memberId: string): PokerHand {
  const index = hand.seats.findIndex((seat) => seat.memberId === memberId);
  const seat = hand.seats[index];

  if (!seat || seat.folded || hand.status === "done") return hand;

  if (hand.turn === index && hand.status === "betting") return applyAction(hand, memberId, { type: "fold" });

  const next = draftOf(hand);

  next.seats[index]!.folded = true;
  next.seats[index]!.last = { action: "fold", amount: 0 };

  return progress(next, hand.turn ?? index);
}

/** Closes the round when nobody has anything left to do, otherwise finds who acts next. */
function progress(hand: Draft, from: number): Draft {
  const live = hand.seats.filter((seat) => !seat.folded);

  if (live.length === 1) return finish(hand);

  const acting = hand.seats.filter(canAct);
  const nobodyCanRespond = acting.length <= 1 && acting.every((seat) => seat.bet >= hand.currentBet);
  const pending = hand.seats.filter((seat) => needsAction(seat, hand.currentBet));

  if (nobodyCanRespond || pending.length === 0) {
    hand.status = "between";
    hand.turn = null;

    return hand;
  }

  hand.status = "betting";

  // The seat on turn keeps it while it still owes an action (someone folding out of turn changes nothing for it).
  if (hand.turn === null || !needsAction(hand.seats[hand.turn]!, hand.currentBet)) {
    const next = nextWhere(hand.seats, from, (seat) => needsAction(seat, hand.currentBet));

    hand.turn = next < 0 ? null : next;
  }

  return hand;
}

/** Deals the next street (or settles after the river) once a round is closed. */
export function nextStreet(hand: PokerHand): PokerHand {
  if (hand.status !== "between") throw new PokerError("wrong_phase");

  const next = draftOf(hand);

  if (next.street === "river") return finish(next);

  const deck = [...next.deck];
  const count = next.street === "pre" ? 3 : 1;

  next.board = [...next.board, ...Array.from({ length: count }, () => deck.pop()!)];
  next.deck = deck;
  next.street = next.street === "pre" ? "flop" : next.street === "flop" ? "turn" : "river";
  next.currentBet = 0;
  next.minRaise = BIG_BLIND;

  for (const seat of next.seats) {
    seat.bet = 0;
    seat.acted = false;

    if (!seat.allIn) seat.last = null;
  }

  if (next.seats.filter(canAct).length >= 2) {
    next.status = "betting";
    next.turn = nextWhere(next.seats, next.dealer, canAct);
  } else {
    next.status = "between";
    next.turn = null;
  }

  return next;
}

/** Hands back the uncalled bet, takes the rake, splits the main and side pots, and pays the winners. */
function finish(hand: Draft): Draft {
  const { seats } = hand;
  const live = seats.filter((seat) => !seat.folded);
  const showdown = live.length > 1;
  const byTotal = [...seats].sort((a, b) => b.total - a.total);
  const top = byTotal[0]!;
  const uncalled = top.total - (byTotal[1]?.total ?? 0);

  // Only a player still in the hand gets an unmatched bet back: a folded one forfeits everything they put in.
  if (uncalled > 0 && !top.folded) {
    top.stack += uncalled;
    top.total -= uncalled;
  }

  const potSize = seats.reduce((sum, seat) => sum + seat.total, 0);
  const rakeDue = hand.board.length >= 3 ? Math.min(RAKE_CAP, Math.floor((potSize * RAKE_PERCENT) / 100)) : 0;
  let rake = rakeDue;

  const pots: { amount: number; eligible: Seat[] }[] = [];
  let previous = 0;

  for (const level of [...new Set(seats.map((seat) => seat.total).filter((total) => total > 0))].sort((a, b) => a - b)) {
    const amount = seats.reduce((sum, seat) => sum + Math.min(seat.total, level) - Math.min(seat.total, previous), 0);
    const eligible = live.filter((seat) => seat.total >= level);

    // Chips of a folded player above every live stack belong to the pot below it.
    if (eligible.length === 0 && pots.length > 0) pots[pots.length - 1]!.amount += amount;
    else pots.push({ amount, eligible: eligible.length > 0 ? eligible : live });

    previous = level;
  }

  for (const pot of pots) {
    const taken = Math.min(rake, pot.amount);

    pot.amount -= taken;
    rake -= taken;
  }

  const scores: Record<string, HandScore> = {};

  if (showdown) {
    for (const seat of live) scores[seat.memberId] = bestScore([...seat.cards, ...hand.board]);
  }

  const won: Record<string, number> = {};
  const fromButton = (seat: Seat): number => (seats.indexOf(seat) - hand.dealer - 1 + seats.length) % seats.length;

  for (const pot of pots) {
    let winners: Seat[] = pot.eligible;

    if (showdown) {
      let best: HandScore | null = null;

      winners = [];

      for (const seat of pot.eligible) {
        const score = scores[seat.memberId]!;
        const difference = best === null ? 1 : compareScores(score, best);

        if (difference > 0) {
          best = score;
          winners = [seat];
        } else if (difference === 0) {
          winners.push(seat);
        }
      }
    }

    winners.sort((a, b) => fromButton(a) - fromButton(b));

    const share = Math.floor(pot.amount / winners.length);
    const odd = pot.amount - share * winners.length;

    winners.forEach((seat, index) => {
      const amount = share + (index === 0 ? odd : 0);

      seat.stack += amount;
      won[seat.memberId] = (won[seat.memberId] ?? 0) + amount;
    });
  }

  for (const seat of seats) seat.bet = 0;

  hand.status = "done";
  hand.turn = null;
  hand.result = { showdown, rake: rakeDue - rake, won, scores };

  return hand;
}

/** Chips in the middle: what everyone put in so far, uncalled chips included until the hand is settled. */
export const potOf = (hand: PokerHand): number => hand.seats.reduce((sum, seat) => sum + seat.total, 0);
