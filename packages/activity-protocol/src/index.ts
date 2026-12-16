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

export type GameId = "blackjack" | "roulette" | "slots" | "snake" | "poker" | "dice";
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

/** One released version of the bot, as announced to players (French text, newest first in `HallView.news`). */
export type NewsEntry = Readonly<{ version: string; date: string; title: string; items: readonly string[] }>;

/** The lounge of a voice channel: players vote for a game, the majority starts it. */
export type HallView = Readonly<{
  phase: "voting" | "launching" | "open";
  members: readonly HallMember[];
  /** Connected members who develop the bot (Discord application team): the interface gives their name a special effect. */
  developers: readonly string[];
  /** Votes it takes to start (a strict majority of the connected members). */
  need: number;
  /** Time left before the table opens while launching. */
  launchInMs: number | null;
  game: GameId | null;
  you: string;
  level: LevelView | null;
  /** Set while you watch instead of playing; `target` is the player whose game you follow (`null`: the game in general). */
  watching: Readonly<{ target: string | null }> | null;
  /** The latest releases, for the « Quoi de neuf ? » window. */
  news: readonly NewsEntry[];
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
  | Readonly<{ type: "slots_spin"; bet: number }>
  /** Snake Battle: commits the stake of the match (every player puts the same amount in the pot). */
  | Readonly<{ type: "snake_ready"; bet: number }>
  | Readonly<{ type: "snake_unready" }>
  /** 0 up, 1 right, 2 down, 3 left, as pressed (the server applies inverted controls). */
  | Readonly<{ type: "snake_dir"; dir: 0 | 1 | 2 | 3 }>
  /** Spends the bonus held in the slot. */
  | Readonly<{ type: "snake_use" }>
  /** Starts a new match once the final result is shown. */
  | Readonly<{ type: "snake_again" }>
  /** Dice: commits a whole slip (amount per spot, see `DiceView`) and stakes it. */
  | Readonly<{ type: "dice_ready"; bets: Readonly<Record<string, number>> }>
  | Readonly<{ type: "dice_unready" }>
  /** Poker: sits at the table with `amount` chips taken from the wallet (also a rebuy once the stack is empty). */
  | Readonly<{ type: "poker_sit"; amount: number }>
  /** Cashes out: at once between hands, after the current hand otherwise (sent again, it cancels). */
  | Readonly<{ type: "poker_leave" }>
  | Readonly<{ type: "poker_fold" }>
  /** Checks when there is nothing to call. */
  | Readonly<{ type: "poker_call" }>
  /** Bets or raises so that the total bet of the round becomes `to`. */
  | Readonly<{ type: "poker_raise"; to: number }>
  /** Buys a priced cosmetic of the shop with the member's coins. */
  | Readonly<{ type: "buy_cosmetic"; slot: string; id: string }>
  /** What the player wears (`slot` -> item id). The server keeps only what the player may wear and shows it to the room. */
  | Readonly<{ type: "equip"; look: Readonly<Record<string, string>> }>;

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
  | "need_players"
  | "unknown_item"
  | "already_owned"
  | "not_for_sale"
  | "table_full"
  | "unauthorized"
  | "internal";

export type ServerMessage =
  | Readonly<{ type: "table"; table: TableView }>
  | Readonly<{ type: "hall"; hall: HallView }>
  | Readonly<{ type: "roulette"; roulette: RouletteView }>
  | Readonly<{ type: "slots"; slots: SlotsView }>
  | Readonly<{ type: "snake"; snake: SnakeView }>
  | Readonly<{ type: "dice"; dice: DiceView }>
  | Readonly<{ type: "poker"; poker: PokerView }>
  | Readonly<{ type: "react"; memberId: string; emoji: Reaction }>
  /** What the receiver owns in the shop, as `slot:id` keys (bought items, and the developer ones for developers). */
  | Readonly<{ type: "cosmetics"; owned: readonly string[] }>
  /** What every connected member of the room wears (`slot` -> item id), so players see each other's skins. */
  | Readonly<{ type: "looks"; looks: Readonly<Record<string, Readonly<Record<string, string>>>> }>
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
  /** Already includes the last spin, win included: the interface hides the win until the reels have stopped. */
  balance: number | null;
  /**
   * Revision of `balance`: only grows, one step per change the server accepted. A view carrying an older revision
   * than one already shown is stale and must be ignored.
   */
  balanceRev: number;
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

export type SnakePhase = "bet" | "count" | "play" | "roundend" | "final";
export type SnakeItemKind = "food" | "speed" | "grow" | "shrink" | "slow" | "inv";
export type SnakeBonus = "speed" | "grow" | "shrink";

export type SnakePlayer = Readonly<{
  memberId: string;
  name: string;
  wallet: number | null;
  /** Colour index (0-7), stable for the whole match. */
  slot: number;
  /** Before the match: the stake is committed. */
  ready: boolean;
  wins: number;
  kills: number;
  alive: boolean;
  /** Left the match: the stake stays in the pot. */
  left: boolean;
  held: SnakeBonus | null;
  /** Milliseconds left of each effect (`inv` inverts the controls). */
  fx: Readonly<{ speed: number; slow: number; inv: number }>;
}>;

export type SnakeBody = Readonly<{ memberId: string; dir: 0 | 1 | 2 | 3; cells: readonly (readonly [number, number])[] }>;

/** Short-lived marker the interface plays once (shockwave on a wrap, a death, a bonus). */
export type SnakePop = Readonly<{ id: number; x: number; y: number; kind: "wrap" | "kill" | "use" | "mal" }>;

export type SnakeFeedEntry = Readonly<{ id: number; victim: string; killer: string | null; how: "bite" | "head" | "hit" }>;

export type SnakeFinalRow = Readonly<{ memberId: string; rank: number; wins: number; kills: number; pay: number }>;

/** Snake Battle as one member sees it; `you` is not among `players` for someone who only watches. */
export type SnakeView = Readonly<{
  phase: SnakePhase;
  round: number;
  rounds: number;
  grid: Readonly<{ w: number; h: number }>;
  you: string;
  balance: number | null;
  /** Stakes the table offers. */
  bets: readonly number[];
  /** The stake committed by the first ready player; everyone else must match it. `null` while nobody is ready. */
  bet: number | null;
  pot: number;
  /** Members on the game screen right now (enough to start when at least 2). */
  present: number;
  players: readonly SnakePlayer[];
  snakes: readonly SnakeBody[];
  items: readonly Readonly<{ id: number; kind: SnakeItemKind; x: number; y: number }>[];
  pops: readonly SnakePop[];
  feed: readonly SnakeFeedEntry[];
  /** 3, 2, 1, 0 (go) during the countdown. */
  count: number | null;
  timeLeftMs: number;
  /** Set once a round ends: `winner` is `null` on a tie. */
  roundResult: Readonly<{ winner: string | null; reason: "last" | "time" | "none" }> | null;
  final: readonly SnakeFinalRow[] | null;
  /** Time left before the match starts without the members who are not ready yet. */
  deadline: Deadline | null;
  limits: Readonly<{ min: number; max: number }>;
  level: LevelView | null;
}>;

export type DicePhase = "bet" | "roll" | "result";

export type DicePlayer = Readonly<{
  memberId: string;
  name: string;
  wallet: number | null;
  /** The slip is committed and staked. */
  ready: boolean;
  /** Only once ready: what the others may see of the slip. */
  total: number;
  /** Net result of the throw; only in the result phase. */
  net: number | null;
}>;

/** One spot of the layout. Ids: `under`, `seven`, `over`, `double`, `t2`…`t12` (without `t7`). */
export type DiceSpotView = Readonly<{
  id: string;
  /** Total return of a win, stake included (x2.3 is 2.3). */
  mult: number;
  /** Most that can be staked on this spot. */
  max: number;
}>;

/** The dice as one player sees it. One throw per round for the whole table; everyone bets against the casino. */
export type DiceView = Readonly<{
  phase: DicePhase;
  round: number;
  /** Totals of the last throws, most recent first. */
  history: readonly number[];
  /** Known from the start of the roll (the 3D dice need it to land), shown by the interface once they stop. */
  dice: readonly [number, number] | null;
  deadline: Deadline | null;
  players: readonly DicePlayer[];
  /** Your own committed slip, to restore the layout after a reconnect. */
  mine: Readonly<Record<string, number>> | null;
  you: string;
  balance: number | null;
  limits: Readonly<{ min: number; max: number }>;
  spots: readonly DiceSpotView[];
  /** Most a single spot can pay back, stake included. */
  maxWin: number;
  /** Mean house edge over the layout, in percent. */
  edgePct: number;
  level: LevelView | null;
}>;

/** What a player did last in the current round of betting. */
export type PokerLast = Readonly<{ action: "fold" | "check" | "call" | "bet" | "raise" | "allin" | "sb" | "bb"; amount: number }>;

/** The best hand a player holds: category 0 (high card) to 8 (straight flush), `high` the rank (2-14) that names it. */
export type PokerHandRank = Readonly<{ category: number; high: number }>;

export type PokerSeatView = Readonly<{
  memberId: string;
  name: string;
  /** Chips behind. */
  stack: number;
  /** Chips put in during the current round of betting. */
  bet: number;
  /** Hole cards: yours face up, the others face down (`null`) until a showdown. Empty when not dealt in. */
  cards: readonly CardView[];
  folded: boolean;
  allIn: boolean;
  dealer: boolean;
  /** Must act now. */
  acting: boolean;
  /** Sat down while a hand is on: plays from the next one. */
  waiting: boolean;
  /** Will cash out after this hand. */
  leaving: boolean;
  last: PokerLast | null;
  /** Chips taken from the pot; only once the hand is settled. */
  won: number | null;
  /** Hand shown at the showdown. */
  hand: PokerHandRank | null;
}>;

export type PokerPhase = "wait" | "hand" | "handend";

/** Texas Hold'em as one member sees it: the other players' cards and the deck never reach the client. */
export type PokerView = Readonly<{
  phase: PokerPhase;
  /** Hands dealt since the table opened. */
  hand: number;
  /** Seated players, you first when you sit, then clockwise. */
  seats: readonly PokerSeatView[];
  /** Community cards dealt so far. */
  board: readonly CardView[];
  pot: number;
  blinds: Readonly<{ small: number; big: number }>;
  rake: Readonly<{ percent: number; cap: number }>;
  /** Range of chips one can bring to the table. */
  buyIn: Readonly<{ min: number; max: number }>;
  you: string;
  /** Wallet, not the chips on the table. */
  balance: number | null;
  seated: boolean;
  /** Chips to put in to stay in the hand; only on your turn. */
  toCall: number;
  /** Smallest and largest total bet of a raise; `canRaise` is false when only calling is possible. */
  raise: Readonly<{ min: number; max: number }> | null;
  turn: string | null;
  deadline: Deadline | null;
  /** Your best hand once the flop is out. */
  mine: PokerHandRank | null;
  /** Rake taken from the hand just played; only once settled. */
  rakeTaken: number | null;
  level: LevelView | null;
}>;
export * from "./adventure.ts";
