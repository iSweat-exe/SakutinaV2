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

export type GameId = "blackjack" | "roulette" | "slots";
export type Reaction = "🔥" | "😂" | "😭" | "👏" | "💀" | "🤑";

/** Progress towards the next level (the bot's XP, `/me xp`). */
export type LevelView = Readonly<{ level: number; into: number; needed: number }>;

export type SeatView = Readonly<{
  memberId: string;
  /** Display name on the server (nickname, else Discord name). */
  name: string;
  /** Wallet of the seated member; `null` until known. */
  wallet: number | null;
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

/** What the player must answer before this many ms, and how long the whole window lasts (the server's clock is never trusted). */
export type Deadline = Readonly<{ kind: "bet" | "turn" | "result"; remainingMs: number; durationMs: number }>;

export type RankingEntry = Readonly<{ memberId: string; name: string; net: number }>;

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
  /** Rounds played at this table since it opened, starting at 1. */
  round: number;
  deadline: Deadline | null;
  /** Connected members at the table without a seat. */
  bench: readonly Readonly<{ memberId: string; name: string }>[];
  level: LevelView | null;
  /** Cumulative net gain of everyone who played here, best first. */
  ranking: readonly RankingEntry[];
}>;

export type HallMember = Readonly<{
  memberId: string;
  name: string;
  wallet: number | null;
  vote: GameId | null;
  /** On a game screen right now: someone others can watch. */
  playing: boolean;
  /** Watching a game without playing. */
  spectating: boolean;
}>;

/** The lounge of a voice channel: players vote for a game, the majority starts it. */
export type HallView = Readonly<{
  phase: "voting" | "launching" | "open";
  members: readonly HallMember[];
  /** Votes it takes to start (a strict majority of the connected members). */
  need: number;
  /** Time left before the table opens while launching. */
  launchInMs: number | null;
  game: GameId | null;
  you: string;
  level: LevelView | null;
  /** Set while you watch instead of playing; `target` is the player whose game you follow (`null`: the game in general). */
  watching: Readonly<{ target: string | null }> | null;
}>;

export type ClientMessage =
  | Readonly<{ type: "sit" }>
  | Readonly<{ type: "leave" }>
  | Readonly<{ type: "bet"; amount: number }>
  | Readonly<{ type: "hit" }>
  | Readonly<{ type: "stand" }>
  | Readonly<{ type: "double" }>
  | Readonly<{ type: "vote"; game: GameId }>
  | Readonly<{ type: "unvote" }>
  | Readonly<{ type: "enter" }>
  /** Opens a game right away for the sender, without waiting for the vote (only while the lounge is voting). */
  | Readonly<{ type: "solo"; game: GameId }>
  /** Follows a game read-only; `memberId` picks the player to follow. `enter` turns a spectator into a player, `back` leaves. */
  | Readonly<{ type: "watch"; memberId?: string }>
  | Readonly<{ type: "back" }>
  | Readonly<{ type: "react"; emoji: Reaction }>
  /** Commits a whole slip (amount per cell, see `RouletteView`) and stakes it. */
  | Readonly<{ type: "roulette_ready"; bets: Readonly<Record<string, number>> }>
  | Readonly<{ type: "roulette_unready" }>
  /** One spin of the slot machine, staked and settled at once like `/casino slots`. */
  | Readonly<{ type: "slots_spin"; bet: number }>;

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
  | "no_slip"
  | "casino_limit"
  | "spectating"
  | "no_game"
  | "unauthorized"
  | "internal";

export type ServerMessage =
  | Readonly<{ type: "table"; table: TableView }>
  | Readonly<{ type: "hall"; hall: HallView }>
  | Readonly<{ type: "roulette"; roulette: RouletteView }>
  | Readonly<{ type: "slots"; slots: SlotsView }>
  | Readonly<{ type: "react"; memberId: string; emoji: Reaction }>
  | Readonly<{ type: "error"; code: ErrorCode }>;

export type RoulettePhase = "bet" | "spin" | "result";

export type RoulettePlayer = Readonly<{
  memberId: string;
  name: string;
  wallet: number | null;
  /** The slip is committed and staked. */
  ready: boolean;
  /** Only once ready: what the others may see of the slip. */
  total: number;
  cells: number;
  firstKey: string | null;
  /** Net result of the spin; only in the result phase. */
  net: number | null;
}>;

/**
 * The roulette as one player sees it. Cells are named `n0`…`n36`, `red`, `black`, `odd`, `even`, `low`, `high`,
 * `d1`…`d3` (dozens) and `c1`…`c3` (columns, `c1` holds 1, 4, 7…).
 */
export type RouletteView = Readonly<{
  phase: RoulettePhase;
  round: number;
  history: readonly number[];
  /** Known from the start of the spin (the wheel needs it to turn), shown by the interface once the ball lands. */
  result: number | null;
  deadline: Deadline | null;
  players: readonly RoulettePlayer[];
  /** Committed slips of everyone (cell, member, amount), for the coloured dots on the layout. */
  slips: readonly Readonly<{ memberId: string; key: string; amount: number }>[];
  /** Your own committed slip, to restore the layout after a reconnect. */
  mine: Readonly<Record<string, number>> | null;
  you: string;
  balance: number | null;
  limits: Readonly<{ min: number; max: number }>;
  level: LevelView | null;
}>;

export type SlotSymbol = "cherry" | "lemon" | "plum" | "bell" | "seven";

/** One settled spin. The middle line is the only one that pays; `payout` includes the stake, `jackpot` is the pot won on top. */
export type SlotsSpin = Readonly<{
  /** Increases with every spin of this member: a new id means a new spin to animate. */
  id: number;
  bet: number;
  reels: readonly [SlotSymbol, SlotSymbol, SlotSymbol];
  payout: number;
  jackpot: number;
}>;

export type SlotsFeedEntry = Readonly<{
  id: number;
  memberId: string;
  name: string;
  reels: readonly [SlotSymbol, SlotSymbol, SlotSymbol];
  payout: number;
  jackpot: number;
}>;

/** The slot machine as one player sees it. The pay table comes from the bot's rules, never from the interface. */
export type SlotsView = Readonly<{
  you: string;
  /** Already includes the last spin: the interface holds it back until the reels have stopped. */
  balance: number | null;
  limits: Readonly<{ min: number; max: number }>;
  level: LevelView | null;
  /** The pot of the server (5 % of every loss), won by three 7s. */
  pot: number;
  /** Your last spin; `null` until you spin. */
  spin: SlotsSpin | null;
  /** Wins of the room, most recent first, shown once their reels have stopped. */
  feed: readonly SlotsFeedEntry[];
  pays: Readonly<{ triple: Readonly<Record<SlotSymbol, number>>; twoCherries: number }>;
}>;
