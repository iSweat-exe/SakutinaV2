import type { Random } from "@/domain/casino/casino-rules.ts";
import { bestScore, pokerDeck, POKER_SUITS, type PokerCard } from "@/domain/casino/poker.ts";
import {
  BIG_BLIND,
  BUY_IN_MAX,
  BUY_IN_MIN,
  MAX_SEATS,
  MIN_SEATS,
  PokerError,
  RAKE_CAP,
  RAKE_PERCENT,
  SMALL_BLIND,
  applyAction,
  forceFold,
  nextStreet,
  optionsOf,
  potOf,
  startHand,
  type PokerAction,
  type PokerHand,
} from "@/domain/casino/poker-table.ts";
import { logger } from "@/shared/logger.ts";
import type { CardView, Deadline, ErrorCode, LevelView, PokerSeatView, PokerView, Rank } from "@sakutina/activity-protocol";

/** The coins side of the poker: backed by the bot's casino in production, by an in-memory fake in tests. */
export interface PokerBank {
  buyIn(guildId: string, memberId: string, amount: number, key: string): Promise<void>;
  cashOut(guildId: string, memberId: string, amount: number, key: string): Promise<void>;
}

export type PokerOptions = Readonly<{
  /** Time a player has to act before they check (or fold). */
  actMs: number;
  /** A closed betting round stays on screen this long before the next card. */
  streetMs: number;
  /** Pause between two hands, results on screen. */
  handEndMs: number;
  /** Pause before the first cards of a hand are dealt. */
  dealMs: number;
  deck: () => readonly PokerCard[];
  newId: () => string;
}>;

export const defaultPokerOptions = (random: Random): Pick<PokerOptions, "actMs" | "streetMs" | "handEndMs" | "dealMs" | "deck"> => ({
  actMs: 15_000,
  streetMs: 1_100,
  handEndMs: 4_200,
  dealMs: 700,
  deck: () => pokerDeck(random),
});

export class PokerGameError extends Error {
  constructor(readonly code: ErrorCode) {
    super(code);
  }
}

/** What the poker needs from the room that hosts it. */
export interface PokerHost {
  readonly guildId: string;
  /** Members whose screen is the poker (seated or not). */
  participants(): readonly string[];
  nameOf(memberId: string): string;
  walletOf(memberId: string): number | null;
  levelOf(memberId: string): LevelView | null;
  refreshWallet(memberId: string): Promise<void>;
  /** Runs `task` after the room's current work, one at a time. */
  enqueue(task: () => Promise<void>): Promise<void>;
  broadcast(): void;
}

type Sitter = { memberId: string; stack: number; stake: number; leaving: boolean };

const RANK_NAMES: Readonly<Record<number, Rank>> = {
  2: "2",
  3: "3",
  4: "4",
  5: "5",
  6: "6",
  7: "7",
  8: "8",
  9: "9",
  10: "10",
  11: "J",
  12: "Q",
  13: "K",
  14: "A",
};

const faceOf = (card: PokerCard): CardView => ({ rank: RANK_NAMES[card.rank]!, suit: POKER_SUITS[card.suit] });

/**
 * One Texas Hold'em table per voice channel, 2 to 6 players, no limit. It is a game between players: chips taken from a
 * wallet at the buy-in come back at the cash-out, and the only thing the casino keeps is the rake. Nobody from the house
 * ever sits at the table, so no chip is created. The deck and the other players' cards never leave this class.
 */
export class PokerGame {
  private running = false;
  private readonly tableId: string;
  private sitters: Sitter[] = [];
  private buyIns = 0;
  private hand: PokerHand | null = null;
  private handNumber = 0;
  private dealer: string | null = null;
  private phase: PokerView["phase"] = "wait";
  private rakeTaken: number | null = null;
  private deadline: { kind: Deadline["kind"]; endsAt: number; durationMs: number } | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly host: PokerHost,
    private readonly bank: PokerBank,
    private readonly options: PokerOptions,
  ) {
    this.tableId = options.newId();
  }

  get active(): boolean {
    return this.running;
  }

  private key(sitter: Sitter, kind: "in" | "out"): string {
    return `pkr:${this.tableId}:${sitter.memberId}:${sitter.stake}:${kind}`;
  }

  private sitterOf(memberId: string): Sitter | undefined {
    return this.sitters.find((sitter) => sitter.memberId === memberId);
  }

  /** In the hand being played (dealt in, folded or not): its chips are in the engine until it ends. */
  private inHand(memberId: string): boolean {
    return this.phase === "hand" && this.hand !== null && this.hand.seats.some((seat) => seat.memberId === memberId);
  }

  enter(memberId: string): void {
    this.running = true;

    const sitter = this.sitterOf(memberId);

    // Back after a drop: the seat was kept, and so is the wish to stay.
    if (sitter) sitter.leaving = false;
  }

  async sit(memberId: string, amount: number): Promise<void> {
    let sitter = this.sitterOf(memberId);

    if (sitter && sitter.stack > 0) throw new PokerGameError("seated");
    if (sitter && this.inHand(memberId)) throw new PokerGameError("wrong_phase");
    if (!sitter && this.sitters.length >= MAX_SEATS) throw new PokerGameError("full");
    if (!Number.isSafeInteger(amount) || amount < BUY_IN_MIN || amount > BUY_IN_MAX) throw new PokerGameError("bet_limits");

    const next: Sitter = sitter ?? { memberId, stack: 0, stake: 0, leaving: false };

    next.stake = ++this.buyIns;

    // Debited first: a refused buy-in never gives a seat or chips.
    await this.bank.buyIn(this.host.guildId, memberId, amount, this.key(next, "in"));
    next.stack += amount;
    next.leaving = false;

    if (!sitter) {
      this.sitters.push(next);
      sitter = next;
    }

    await this.host.refreshWallet(memberId);
    this.dealWhenReady();
  }

  /** Between hands the chips go back to the wallet at once; during a hand the player finishes it first (sent again, it cancels). */
  async leave(memberId: string): Promise<void> {
    const sitter = this.sitterOf(memberId);

    if (!sitter) return;

    if (this.phase === "hand") {
      sitter.leaving = !sitter.leaving;

      return;
    }

    await this.cashOut(sitter);
    this.dealWhenReady();
  }

  /** The member left the screen or dropped: they fold what they hold and take their chips once the hand is over. */
  async depart(memberId: string): Promise<void> {
    const sitter = this.sitterOf(memberId);

    if (sitter) {
      if (this.inHand(memberId) && this.hand) {
        sitter.leaving = true;
        this.hand = forceFold(this.hand, memberId);
        this.afterChange();
      } else if (this.phase === "hand") {
        sitter.leaving = true;
      } else {
        await this.cashOut(sitter);
      }
    }

    // Nobody left on the screen and no chips on the table: the table closes.
    if (this.host.participants().length === 0 && this.sitters.length === 0) this.close();

    this.dealWhenReady();
  }

  async act(memberId: string, action: PokerAction): Promise<void> {
    if (this.phase !== "hand" || !this.hand) throw new PokerGameError("wrong_phase");

    try {
      this.hand = applyAction(this.hand, memberId, action);
    } catch (error) {
      if (error instanceof PokerError) throw new PokerGameError(error.code);

      throw error;
    }

    this.afterChange();
  }

  /** The bot stops: the chips of everyone, and what is in the middle of a hand in progress, go back to their owners. */
  async abort(): Promise<void> {
    this.clearTimer();

    const inPlay = this.phase === "hand" ? this.hand : null;

    for (const sitter of [...this.sitters]) {
      const seat = inPlay?.seats.find((candidate) => candidate.memberId === sitter.memberId);

      // An interrupted hand is void: what each player put in comes back, rake included.
      sitter.stack = seat ? seat.stack + seat.total : sitter.stack;
      await this.cashOut(sitter).catch((error: unknown) => {
        logger.error("Poker refund failed", {
          guildId: this.host.guildId,
          memberId: sitter.memberId,
          error: error instanceof Error ? error.message : String(error),
        });
      });
    }

    this.hand = null;
    this.running = false;
    this.phase = "wait";
  }

  private async cashOut(sitter: Sitter): Promise<void> {
    if (sitter.stack > 0) {
      await this.bank.cashOut(this.host.guildId, sitter.memberId, sitter.stack, this.key(sitter, "out"));
    }

    this.sitters = this.sitters.filter((other) => other !== sitter);
    await this.host.refreshWallet(sitter.memberId).catch(() => undefined);
  }

  private close(): void {
    this.clearTimer();
    this.running = false;
    this.hand = null;
    this.phase = "wait";
    this.dealer = null;
  }

  private eligible(): Sitter[] {
    return this.sitters.filter((sitter) => sitter.stack > 0 && !sitter.leaving);
  }

  /** Deals soon when at least two seated players hold chips and nothing is going on. */
  private dealWhenReady(): void {
    if (this.phase === "hand" || this.phase === "handend" || this.timer) return;

    if (this.eligible().length < MIN_SEATS) {
      this.phase = "wait";
      this.hand = null;

      return;
    }

    this.phase = "wait";
    this.arm(null, this.options.dealMs, async () => this.deal());
  }

  private async deal(): Promise<void> {
    const players = this.eligible();

    if (players.length < MIN_SEATS) {
      this.dealWhenReady();
      this.host.broadcast();

      return;
    }

    const previous = players.findIndex((sitter) => sitter.memberId === this.dealer);
    const dealer = previous >= 0 ? (previous + 1) % players.length : this.handNumber % players.length;

    this.dealer = players[dealer]!.memberId;
    this.handNumber += 1;
    this.rakeTaken = null;
    this.phase = "hand";
    this.hand = startHand({ players: players.map(({ memberId, stack }) => ({ memberId, stack })), dealer, deck: this.options.deck() });
    this.afterChange();
    this.host.broadcast();
  }

  /** Decides what happens next after the hand moved: wait for a player, deal the next street, or settle. */
  private afterChange(): void {
    const hand = this.hand;

    if (!hand) return;

    if (hand.status === "betting") {
      const memberId = hand.seats[hand.turn!]!.memberId;

      this.arm("turn", this.options.actMs, async () => {
        const options = this.hand ? optionsOf(this.hand, memberId) : null;

        if (!options) return;

        await this.act(memberId, options.toCall > 0 ? { type: "fold" } : { type: "call" });
        this.host.broadcast();
      });
    } else if (hand.status === "between") {
      this.arm(null, this.options.streetMs, async () => {
        if (!this.hand) return;

        this.hand = nextStreet(this.hand);
        this.afterChange();
        this.host.broadcast();
      });
    } else {
      this.settle(hand);
    }
  }

  private settle(hand: PokerHand): void {
    this.clearTimer();

    for (const seat of hand.seats) {
      const sitter = this.sitterOf(seat.memberId);

      if (sitter) sitter.stack = seat.stack;
    }

    this.rakeTaken = hand.result?.rake ?? 0;
    this.phase = "handend";
    this.arm("result", this.options.handEndMs, async () => {
      this.timer = undefined;

      // Those who asked to go (or dropped) cash out now; the others stay for the next hand.
      for (const sitter of this.sitters.filter((other) => other.leaving))
        await this.cashOut(sitter).catch((error: unknown) => {
          logger.error("Poker cash-out failed", {
            guildId: this.host.guildId,
            memberId: sitter.memberId,
            error: error instanceof Error ? error.message : String(error),
          });
        });

      this.phase = "wait";
      this.hand = null;

      if (this.host.participants().length === 0 && this.sitters.length === 0) {
        this.close();
      } else {
        this.dealWhenReady();
      }

      this.host.broadcast();
    });
  }

  private arm(kind: Deadline["kind"] | null, delayMs: number, task: () => Promise<void>): void {
    this.clearTimer();
    this.deadline = kind ? { kind, endsAt: Date.now() + delayMs, durationMs: delayMs } : null;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.deadline = null;
      this.host
        .enqueue(task)
        .catch((error: unknown) =>
          logger.error("Poker timer failed", { guildId: this.host.guildId, error: error instanceof Error ? error.message : String(error) }),
        );
    }, delayMs);
    this.timer.unref?.();
  }

  private clearTimer(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.deadline = null;
  }

  viewFor(memberId: string): PokerView {
    const hand = this.hand;
    const result = this.phase === "handend" ? (hand?.result ?? null) : null;
    const seated = this.sitterOf(memberId);
    const ordered = seated
      ? [...this.sitters.slice(this.sitters.indexOf(seated)), ...this.sitters.slice(0, this.sitters.indexOf(seated))]
      : this.sitters;
    const options = hand ? optionsOf(hand, memberId) : null;
    const mySeat = hand?.seats.find((seat) => seat.memberId === memberId);

    const seats = ordered.map((sitter): PokerSeatView => {
      const seat = hand?.seats.find((candidate) => candidate.memberId === sitter.memberId);
      const mine = sitter.memberId === memberId;
      const shown = mine || (result?.showdown === true && seat !== undefined && !seat.folded);
      const score = result?.scores[sitter.memberId];

      return {
        memberId: sitter.memberId,
        name: this.host.nameOf(sitter.memberId),
        stack: seat ? seat.stack : sitter.stack,
        bet: seat?.bet ?? 0,
        cards: seat ? seat.cards.map((card) => (shown ? faceOf(card) : null)) : [],
        folded: seat?.folded ?? false,
        allIn: seat?.allIn ?? false,
        dealer: hand !== null && hand.seats[hand.dealer]?.memberId === sitter.memberId,
        acting: hand?.status === "betting" && hand.turn !== null && hand.seats[hand.turn]?.memberId === sitter.memberId,
        waiting: hand !== null && seat === undefined && sitter.stack > 0,
        leaving: sitter.leaving,
        last: seat?.last ?? null,
        won: result && seat ? (result.won[sitter.memberId] ?? 0) : null,
        hand: score ? { category: score[0]!, high: score[1] ?? 0 } : null,
      };
    });

    const board = hand?.board.map(faceOf) ?? [];
    const own = mySeat && hand && hand.board.length >= 3 ? bestScore([...mySeat.cards, ...hand.board]) : null;

    return {
      phase: this.phase,
      hand: this.handNumber,
      seats,
      board,
      pot: hand ? potOf(hand) : 0,
      blinds: { small: SMALL_BLIND, big: BIG_BLIND },
      rake: { percent: RAKE_PERCENT, cap: RAKE_CAP },
      buyIn: { min: BUY_IN_MIN, max: BUY_IN_MAX },
      you: memberId,
      balance: this.host.walletOf(memberId),
      seated: seated !== undefined,
      toCall: options?.toCall ?? 0,
      raise: options?.canRaise ? { min: options.minTo, max: options.maxTo } : null,
      turn: hand?.status === "betting" && hand.turn !== null ? (hand.seats[hand.turn]?.memberId ?? null) : null,
      deadline: this.deadline && {
        kind: this.deadline.kind,
        remainingMs: Math.max(0, this.deadline.endsAt - Date.now()),
        durationMs: this.deadline.durationMs,
      },
      mine: own ? { category: own[0]!, high: own[1] ?? 0 } : null,
      rakeTaken: this.phase === "handend" ? this.rakeTaken : null,
      level: this.host.levelOf(memberId),
    };
  }
}
