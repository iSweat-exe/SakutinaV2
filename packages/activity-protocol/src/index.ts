/**
 * Contract between the Activity interface (apps/activity) and its server (apps/bot/src/tables). Types only: no
 * dependency and no runtime code, so neither side can reach into the other.
 */

export type Rank = "A" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "10" | "J" | "Q" | "K";
export type Suit = "♠" | "♥" | "♦" | "♣";

/** A card as a player sees it; `null` is face down (the dealer's second card while the round runs). */
export type CardView = Readonly<{ rank: Rank; suit: Suit }> | null;

export type SeatStatus = "betting" | "ready" | "playing" | "stood" | "bust" | "blackjack";
export type Phase = "betting" | "playing" | "finished";
export type Outcome = "blackjack" | "win" | "push" | "lose";

export type SeatView = Readonly<{
  memberId: string;
  /** Display name on the server (nickname, else Discord name). */
  name: string;
  bet: number;
  hand: readonly CardView[];
  /** `null` while the hand has no cards. */
  total: number | null;
  status: SeatStatus;
  /** Only set once the round is finished. */
  outcome: Outcome | null;
  /** Net gain; only set once the round is finished. */
  net: number | null;
}>;

/** A table as one player sees it: never the remaining deck, never the hole card. */
export type TableView = Readonly<{
  phase: Phase;
  seats: readonly SeatView[];
  dealer: readonly CardView[];
  dealerTotal: number | null;
  /** Member whose turn it is; `null` outside the playing phase. */
  turn: string | null;
  /** The member receiving this view. */
  you: string;
  /** Wallet of the member receiving this view; `null` until known. */
  balance: number | null;
  /** Blackjack bet range on this server. */
  limits: Readonly<{ min: number; max: number }>;
}>;

export type ClientMessage =
  | Readonly<{ type: "sit" }>
  | Readonly<{ type: "leave" }>
  | Readonly<{ type: "bet"; amount: number }>
  | Readonly<{ type: "hit" }>
  | Readonly<{ type: "stand" }>
  | Readonly<{ type: "double" }>;

export type ErrorCode =
  | "full"
  | "seated"
  | "not_seated"
  | "wrong_phase"
  | "not_your_turn"
  | "cannot_double"
  | "bad_bet"
  | "no_bets"
  | "insufficient_funds"
  | "bet_limits"
  | "game_closed"
  | "casino_limit"
  | "unauthorized"
  | "internal";

export type ServerMessage =
  | Readonly<{ type: "table"; table: TableView }>
  | Readonly<{ type: "error"; code: ErrorCode }>;
