import { shuffledDeck, type Card, type Outcome } from "@/domain/casino/blackjack.ts";
import type { Random } from "@/domain/casino/casino-rules.ts";
import {
  TableError,
  canDoubleSeat,
  doubleDown,
  emptyTable,
  hit,
  leave,
  nextRound,
  placeBet,
  playDealer,
  settle,
  sit,
  stand,
  startRoundWithDeck,
  type Table,
} from "@/domain/casino/blackjack-table.ts";
import { throwDice } from "@/domain/casino/dice-table.ts";
import { EconomyError } from "@/domain/economy/economy-error.ts";
import { logger } from "@/shared/logger.ts";
import { CHANGELOG } from "@/domain/changelog/entries.ts";
import type { ClientMessage, Deadline, ErrorCode, GameId, HallView, LevelView, ServerMessage } from "@sakutina/activity-protocol";
import { DiceError, DiceGame, type DiceBank, type DiceOptions } from "./dice-game.ts";
import { CosmeticError } from "@/domain/casino/cosmetic-service.ts";
import { canWear, cosmeticRule } from "@/domain/casino/cosmetics.ts";
import { Hall, LAUNCH_MS } from "./hall.ts";
import { PokerGame, PokerGameError, defaultPokerOptions, type PokerBank, type PokerOptions } from "./poker-game.ts";
import { RouletteError, RouletteGame, type RouletteBank, type RouletteOptions } from "./roulette-game.ts";
import { randomInt, secureRandom } from "@/domain/casino/casino-rules.ts";
import { SlotsError, SlotsGame, type SlotsBank, type SlotsOptions } from "./slots-game.ts";
import { SnakeError, SnakeGame, type SnakeBank, type SnakeOptions } from "./snake-game.ts";
import { tableViewFor } from "./table-view.ts";

/** The coins side of a table: backed by the bot's casino in production, by an in-memory fake in tests. */
export interface TableBank {
  limits(guildId: string): Promise<Readonly<{ enabled: boolean; min: number; max: number }>>;
  wallet(guildId: string, memberId: string): Promise<number>;
  stake(guildId: string, memberId: string, bet: number, key: string): Promise<void>;
  double(guildId: string, memberId: string, bet: number, key: string): Promise<void>;
  pay(guildId: string, memberId: string, outcome: Outcome, payout: number, key: string): Promise<void>;
  refund(guildId: string, memberId: string, bet: number, key: string): Promise<void>;
  /** Level and progress of a member (`/me xp`); optional so a bank without XP still works. */
  progress?(guildId: string, memberId: string): Promise<LevelView | null>;
  /** Without it the roulette is closed. */
  roulette?: RouletteBank;
  /** Without it the slot machine is closed. */
  slots?: SlotsBank;
  /** Without it Snake Battle is closed. */
  snake?: SnakeBank;
  /** Without it the dice are closed. */
  dice?: DiceBank;
  /** Without it the poker is closed. */
  poker?: PokerBank;
  /** Without it the shop is empty: nothing is owned and nothing can be bought. */
  cosmetics?: CosmeticBank;
}

/** Ownership and purchases of the Activity shop. */
export interface CosmeticBank {
  owned(guildId: string, memberId: string, developer: boolean): Promise<string[]>;
  buy(guildId: string, memberId: string, slot: string, id: string, developer: boolean): Promise<string[]>;
}

export type Client = Readonly<{ send(message: ServerMessage): void }>;

export type RoomOptions = Readonly<{
  /** After the first bet, the others have this long before the deal starts without them. */
  betWindowMs: number;
  /** A player who does nothing for this long stands automatically. */
  turnMs: number;
  /** How long results stay on screen before the next round. */
  resultMs: number;
  /** One round's deck. Always shuffled in production; tests stack it. */
  deck: () => readonly Card[];
  newId: () => string;
  /** Minimum gap between two emoji reactions of one member. */
  reactionGapMs: number;
  /** Lobby countdown once the majority has chosen a game. */
  launchMs: number;
  /** Safety-net re-read of connected members' wallets (changes are normally pushed). Off when absent. */
  walletSyncMs?: number;
  /** Whether a Discord user develops the bot; absent in tests (nobody does). */
  isDeveloper?: (memberId: string) => boolean;
  roulette?: Partial<RouletteOptions>;
  slots?: Partial<SlotsOptions>;
  snake?: Partial<SnakeOptions>;
  dice?: Partial<DiceOptions>;
  poker?: Partial<PokerOptions>;
}>;

export const defaultRoomOptions = (random: Random): RoomOptions => ({
  betWindowMs: 20_000,
  turnMs: 30_000,
  resultMs: 8_000,
  deck: () => shuffledDeck(random),
  newId: () => crypto.randomUUID(),
  reactionGapMs: 400,
  launchMs: LAUNCH_MS,
  // Wallet changes are pushed (`TableRegistry.walletChanged`); this slow re-read is only a safety net.
  walletSyncMs: 60_000,
});

/** A refusal that belongs to the room itself rather than to one game. */
class RoomError extends Error {
  constructor(readonly code: ErrorCode) {
    super(code);
  }
}

/** Intents that play a game: a spectator never sends them (the interface hides them, the server refuses them). */
const PLAYER_INTENTS: ReadonlySet<ClientMessage["type"]> = new Set([
  "sit",
  "leave",
  "bet",
  "hit",
  "stand",
  "double",
  "roulette_ready",
  "roulette_unready",
  "slots_spin",
  "snake_ready",
  "snake_unready",
  "snake_dir",
  "snake_use",
  "snake_again",
  "dice_ready",
  "dice_unready",
  "poker_sit",
  "poker_leave",
  "poker_fold",
  "poker_call",
  "poker_raise",
]);

const ECONOMY_CODES: ReadonlySet<string> = new Set(["insufficient_funds", "bet_limits", "game_closed", "casino_limit"]);

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

function errorCodeOf(error: unknown): ErrorCode {
  if (
    error instanceof TableError ||
    error instanceof RouletteError ||
    error instanceof SlotsError ||
    error instanceof SnakeError ||
    error instanceof DiceError ||
    error instanceof PokerGameError ||
    error instanceof RoomError
  )
    return error.code;
  if (error instanceof CosmeticError) return error.code;
  if (error instanceof EconomyError && ECONOMY_CODES.has(error.code)) return error.code as ErrorCode;

  logger.error("Table action failed", { error: messageOf(error) });

  return "internal";
}

/**
 * The table of one voice channel. Every action goes through a queue, one at a time, so two simultaneous clicks can
 * never interleave around a debit. The server is the only judge: clients send intents and only ever receive
 * `tableViewFor` (never the remaining deck or the dealer's hole card).
 */
/** How many releases the « Quoi de neuf ? » window pages through. */
const NEWS_PAGES = 4;
const NEWS = CHANGELOG.slice(0, NEWS_PAGES).map(({ version, date, title, items }) => ({ version, date, title, items }));

export class TableRoom {
  private table: Table = emptyTable();
  private roundId: string;
  private readonly clients = new Map<string, Client>();
  private readonly names = new Map<string, string>();
  private readonly balances = new Map<string, number>();
  /** Revision of each member's balance: the ordering stamp of the source that last set it. */
  private readonly balanceRevs = new Map<string, number>();
  private revClock = 0;
  private readonly levels = new Map<string, LevelView>();
  /** What each connected member wears, already checked against what they may wear. */
  private readonly looks = new Map<string, Record<string, string>>();
  private readonly hall = new Hall();
  /** Members whose screen is the table (seated or on the bench). */
  private readonly atTable = new Set<string>();
  /** Members watching a game read-only, with the player they follow (`null`: the game in general). */
  private readonly spectators = new Map<string, string | null>();
  /** Cumulative net of the night, kept for everyone who played here (names too: they may have left). */
  private readonly sessionNet = new Map<string, number>();
  private readonly sessionNames = new Map<string, string>();
  private readonly lastReaction = new Map<string, number>();
  private round = 1;
  private readonly openedAt = new Date();
  private readonly roulette: RouletteGame | null;
  private readonly slots: SlotsGame | null;
  private readonly snake: SnakeGame | null;
  private readonly dice: DiceGame | null;
  private readonly poker: PokerGame | null;
  private deadline: { kind: Deadline["kind"]; endsAt: number; durationMs: number } | null = null;
  private walletSync: ReturnType<typeof setInterval> | undefined;
  private launchTimer: ReturnType<typeof setTimeout> | undefined;
  private limits = { min: 10, max: 2_000 };
  private queue: Promise<void> = Promise.resolve();
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    readonly guildId: string,
    readonly channelId: string,
    private readonly bank: TableBank,
    private readonly options: RoomOptions,
    private readonly onEmpty: () => void = () => undefined,
  ) {
    this.roundId = options.newId();
    this.roulette = bank.roulette
      ? new RouletteGame(
          {
            guildId,
            participants: () => [...this.atTable].filter((id) => this.clients.has(id)),
            nameOf: (id) => this.names.get(id) ?? "Joueur",
            walletOf: (id) => this.balances.get(id) ?? null,
            levelOf: (id) => this.levels.get(id) ?? null,
            refreshWallet: (id) => this.refreshWallet(id),
            send: (id, message) => this.clients.get(id)?.send(message),
            enqueue: (task) => this.run(task),
            broadcast: () => this.broadcast(),
          },
          bank.roulette,
          {
            betMs: 20_000,
            spinMs: 6_400,
            resultMs: 7_000,
            pocket: () => randomInt(secureRandom, 37),
            newId: options.newId,
            ...options.roulette,
          },
        )
      : null;
    this.slots = bank.slots
      ? new SlotsGame(
          {
            guildId,
            nameOf: (id) => this.names.get(id) ?? "Joueur",
            walletOf: (id) => this.balances.get(id) ?? null,
            walletRevOf: (id) => this.balanceRevs.get(id) ?? 0,
            levelOf: (id) => this.levels.get(id) ?? null,
            refreshWallet: (id) => this.refreshWallet(id),
            enqueue: (task) => this.run(task),
            broadcast: () => this.broadcast(),
          },
          bank.slots,
          { revealMs: 1_600, lockMs: 250, newId: options.newId, ...options.slots },
        )
      : null;
    this.snake = bank.snake
      ? new SnakeGame(
          {
            guildId,
            participants: () => [...this.atTable].filter((id) => this.clients.has(id)),
            audience: () => [...this.clients.keys()].filter((id) => this.atTable.has(id) || this.spectators.has(id)),
            nameOf: (id) => this.names.get(id) ?? "Joueur",
            walletOf: (id) => this.balances.get(id) ?? null,
            levelOf: (id) => this.levels.get(id) ?? null,
            refreshWallet: (id) => this.refreshWallet(id),
            send: (id, message) => this.clients.get(id)?.send(message),
            enqueue: (task) => this.run(task),
            broadcast: () => this.broadcast(),
          },
          bank.snake,
          {
            betMs: 20_000,
            countMs: 900,
            goMs: 600,
            roundEndMs: 2_800,
            tickMs: 33,
            random: secureRandom,
            newId: options.newId,
            ...options.snake,
          },
        )
      : null;
    this.dice = bank.dice
      ? new DiceGame(this.hostOf(), bank.dice, {
          betMs: 15_000,
          rollMs: 3_300,
          resultMs: 4_500,
          roll: () => throwDice(secureRandom),
          newId: options.newId,
          ...options.dice,
        })
      : null;
    this.poker = bank.poker
      ? new PokerGame(this.hostOf(), bank.poker, { ...defaultPokerOptions(secureRandom), newId: options.newId, ...options.poker })
      : null;
  }

  /** Who is at the table and how to reach them: what the dice and the poker need from their room. */
  private hostOf() {
    return {
      guildId: this.guildId,
      participants: () => [...this.atTable].filter((id) => this.clients.has(id)),
      nameOf: (id: string) => this.names.get(id) ?? "Joueur",
      walletOf: (id: string) => this.balances.get(id) ?? null,
      levelOf: (id: string) => this.levels.get(id) ?? null,
      refreshWallet: (id: string) => this.refreshWallet(id),
      enqueue: (task: () => Promise<void>) => this.run(task),
      broadcast: () => this.broadcast(),
    };
  }

  get state(): Table {
    return this.table;
  }

  /** Counters only (no member): what the panel shows of this room. */
  snapshot(): RoomSnapshot {
    return {
      guildId: this.guildId,
      channelId: this.channelId,
      game: this.hall.game,
      phase: this.hall.phase,
      members: this.clients.size,
      players: this.atTable.size,
      spectators: this.spectators.size,
      openedAt: this.openedAt,
    };
  }

  get isEmpty(): boolean {
    return this.clients.size === 0 && this.table.seats.length === 0;
  }

  /**
   * The member's wallet moved elsewhere (a `/work`, a payment): shows it at once. Queued behind the current action so
   * it never lands in the middle of a debit; no database read.
   */
  walletChanged(memberId: string, wallet: number): void {
    if (!this.clients.has(memberId)) return;

    // Stamped now, not when the queue gets to it: a read made by an action queued in between is newer than this push
    // and must not be overwritten by it.
    const stamp = this.tick();

    void this.run(async () => {
      if (!this.clients.has(memberId) || !this.setBalance(memberId, wallet, stamp)) return;

      if (!this.isEmpty) this.broadcast();
    });
  }

  /** Strictly increasing, and never below the clock: a room recreated later still numbers above its predecessor. */
  private tick(): number {
    this.revClock = Math.max(this.revClock + 1, Date.now());

    return this.revClock;
  }

  /**
   * Stores a balance unless a source stamped later has already set it (an old push arriving after a newer read).
   * Returns whether the value changed, which is what decides to tell the clients.
   */
  private setBalance(memberId: string, wallet: number, stamp: number): boolean {
    if (stamp <= (this.balanceRevs.get(memberId) ?? 0)) return false;

    this.balanceRevs.set(memberId, stamp);

    if (this.balances.get(memberId) === wallet) return false;

    this.balances.set(memberId, wallet);

    return true;
  }

  /** A failing task must not block the ones queued behind it. */
  private run(task: () => Promise<void>): Promise<void> {
    const next = this.queue.then(task);
    this.queue = next.catch(() => undefined);

    return next;
  }

  join(memberId: string, name: string, client: Client): Promise<void> {
    return this.run(async () => {
      this.clients.set(memberId, client);
      this.names.set(memberId, name);
      const stamp = this.tick();
      const [limits, wallet] = await Promise.all([this.bank.limits(this.guildId), this.bank.wallet(this.guildId, memberId)]);

      this.limits = { min: limits.min, max: limits.max };
      this.setBalance(memberId, wallet, stamp);
      await this.refreshLevel(memberId);
      await this.sendCosmetics(memberId);
      this.sendLooks(memberId);
      this.startWalletSync();
      this.broadcast();
    });
  }

  /** Runs through the action queue, so a re-read never lands in the middle of a debit. */
  private startWalletSync(): void {
    const every = this.options.walletSyncMs;

    if (!every || this.walletSync) return;

    this.walletSync = setInterval(() => {
      void this.run(async () => {
        let changed = false;

        await Promise.all(
          [...this.clients.keys()].map(async (memberId) => {
            const stamp = this.tick();
            const wallet = await this.bank.wallet(this.guildId, memberId).catch(() => undefined);

            if (wallet !== undefined && this.setBalance(memberId, wallet, stamp)) changed = true;
          }),
        );

        if (changed && !this.isEmpty) this.broadcast();
      });
    }, every);
  }

  private stopWalletSync(): void {
    clearInterval(this.walletSync);
    this.walletSync = undefined;
  }

  /**
   * `client` identifies the closing connection: after a reconnect the old socket closes late and must not evict the
   * new one.
   */
  disconnect(memberId: string, client?: Client): Promise<void> {
    return this.run(async () => {
      if (client && this.clients.get(memberId) !== client) return;

      this.clients.delete(memberId);
      if (this.looks.delete(memberId)) this.broadcastLooks();
      this.hall.forget(memberId);
      this.atTable.delete(memberId);
      this.spectators.delete(memberId);
      this.rehearseHall();
      await this.roulette?.leave(memberId);
      await this.snake?.leave(memberId);
      await this.dice?.leave(memberId);
      await this.poker?.depart(memberId);

      if (this.table.phase === "betting") {
        await this.release(memberId);
      } else if (this.table.phase === "playing" && this.currentMember() === memberId) {
        this.table = stand(this.table, memberId);
        await this.afterAction();
      }

      await this.endIfDeserted();

      this.broadcast();
      this.closeIfEmpty();
    });
  }

  handle(memberId: string, message: ClientMessage): Promise<void> {
    const spinning = message.type === "slots_spin";

    // Claimed before queueing: two quick lever pulls would otherwise both wait their turn and both play.
    if (spinning && this.slots && !this.slots.claim(memberId)) {
      this.clients.get(memberId)?.send({ type: "error", code: "wrong_phase" });

      return Promise.resolve();
    }

    return this.run(async () => {
      try {
        await this.dispatch(memberId, message);
      } catch (error) {
        this.clients.get(memberId)?.send({ type: "error", code: errorCodeOf(error) });
      } finally {
        if (spinning) this.slots?.release(memberId);
      }
    });
  }

  /** Bot shutdown: stakes of an unfinished round go back to their owners. Idempotent through the refund keys. */
  abort(): Promise<void> {
    return this.run(async () => {
      this.clearTimer();
      this.stopWalletSync();
      clearTimeout(this.launchTimer);
      await this.roulette?.abort();
      await this.snake?.abort();
      await this.dice?.abort();
      await this.poker?.abort();

      if (this.table.phase !== "finished") {
        await Promise.all(this.table.seats.filter((seat) => seat.bet > 0).map((seat) => this.refund(seat.memberId, seat.bet)));
      }

      this.table = emptyTable();
    });
  }

  /**
   * The game closes once nobody is on a game screen; whoever was still watching goes back to the vote with everyone
   * else. A hand left in progress is played out first (everyone stands, so it is paid like any other) and the table is
   * emptied: otherwise a lone player who pressed "Salon" mid-round left a seat that kept the game open for nobody.
   */
  private async endIfDeserted(): Promise<void> {
    if (this.hall.phase !== "open" || this.atTable.size > 0) return;

    while (this.table.phase === "playing") {
      const member = this.currentMember();

      if (member === null) break;

      this.table = stand(this.table, member);
    }

    if (this.table.phase === "finished" && this.deadline?.kind !== "result") await this.finish();

    this.clearTimer();
    this.table = emptyTable();
    this.roundId = this.options.newId();
    this.hall.reset();
    this.slots?.stop();
    this.snake?.stop();
    this.spectators.clear();
  }

  /** A player who cannot cover the minimum bet cannot play: the others must not wait for them. */
  private canAfford(memberId: string): boolean {
    return (this.balances.get(memberId) ?? Number.POSITIVE_INFINITY) >= this.limits.min;
  }

  /** Everyone who can play has bet (and at least one has): no reason to keep the betting window open. */
  private readyToDeal(): boolean {
    return (
      this.table.seats.some((seat) => seat.status === "ready") &&
      this.table.seats.every((seat) => seat.status === "ready" || !this.canAfford(seat.memberId))
    );
  }

  /** Whose game this member's screen shows: their own, or the player they watch (for the slots, any player at the machine). */
  private viewerOf(memberId: string): string {
    const watched = this.spectators.get(memberId);

    if (watched === undefined) return memberId;
    if (watched !== null && this.atTable.has(watched) && this.clients.has(watched)) return watched;

    return (this.hall.game === "slots" ? [...this.atTable].find((id) => this.clients.has(id)) : undefined) ?? memberId;
  }

  private currentMember(): string | null {
    return this.table.turn === null ? null : (this.table.seats[this.table.turn]?.memberId ?? null);
  }

  private async dispatch(memberId: string, message: ClientMessage): Promise<void> {
    if (this.spectators.has(memberId) && PLAYER_INTENTS.has(message.type)) throw new RoomError("spectating");

    switch (message.type) {
      case "vote":
        if (this.clients.size < Hall.minPlayers(message.game)) throw new RoomError("need_players");

        this.hall.vote(memberId, message.game);
        this.rehearseHall();
        break;
      case "unvote":
        // Someone already on a game screen keeps the vote that opened it.
        if (this.atTable.has(memberId)) break;

        this.hall.unvote(memberId);
        this.rehearseHall();
        // Backing out of an opened lobby that nobody entered closes it instead of leaving a game nobody plays.
        if (this.hall.voteCount === 0) await this.endIfDeserted();

        break;
      case "solo": {
        // The majority rule exists to agree on a game, not to forbid playing alone: anyone may open a game nobody started.
        if (this.hall.phase !== "voting") throw new TableError("wrong_phase");
        if (this.clients.size < Hall.minPlayers(message.game)) throw new RoomError("need_players");

        clearTimeout(this.launchTimer);
        this.hall.launch(message.game, Date.now());
        this.hall.open();
        break;
      }
      case "watch": {
        if (this.hall.phase !== "open" || this.hall.game === null || this.atTable.has(memberId)) throw new TableError("wrong_phase");

        const target = message.memberId ?? null;

        if (target !== null && (target === memberId || !this.atTable.has(target) || !this.clients.has(target)))
          throw new RoomError("no_game");
        if (target === null && ![...this.atTable].some((id) => this.clients.has(id))) throw new RoomError("no_game");

        this.spectators.set(memberId, target);
        break;
      }
      case "enter":
        this.spectators.delete(memberId);
        this.atTable.add(memberId);

        if (this.hall.game === "roulette") await this.roulette?.enter();
        if (this.hall.game === "slots") await this.slots?.enter();
        if (this.hall.game === "snake") await this.snake?.enter();
        if (this.hall.game === "dice") await this.dice?.enter();
        if (this.hall.game === "poker") this.poker?.enter(memberId);

        break;
      case "dice_ready":
        if (!this.dice) throw new DiceError("game_closed");

        await this.dice.ready(memberId, message.bets);
        break;
      case "dice_unready":
        await this.dice?.unready(memberId);
        break;
      case "poker_sit":
        if (!this.poker?.active || !this.atTable.has(memberId)) throw new PokerGameError("game_closed");

        await this.poker.sit(memberId, message.amount);
        break;
      case "poker_leave":
        await this.poker?.leave(memberId);
        break;
      case "poker_fold":
        await this.pokerGame().act(memberId, { type: "fold" });
        break;
      case "poker_call":
        await this.pokerGame().act(memberId, { type: "call" });
        break;
      case "poker_raise":
        await this.pokerGame().act(memberId, { type: "raise", to: message.to });
        break;
      case "roulette_ready":
        if (!this.roulette) throw new RouletteError("game_closed");

        await this.roulette.ready(memberId, message.bets);
        break;
      case "roulette_unready":
        await this.roulette?.unready(memberId);
        break;
      case "slots_spin":
        if (!this.slots?.active || !this.atTable.has(memberId)) throw new SlotsError("game_closed");

        await this.slots.spin(memberId, message.bet);
        break;
      case "snake_ready":
        if (!this.snake?.active || !this.atTable.has(memberId)) throw new SnakeError("game_closed");

        await this.snake.commit(memberId, message.bet);
        break;
      case "snake_unready":
        await this.snake?.uncommit(memberId);
        break;
      case "snake_dir":
        this.snake?.turn(memberId, message.dir);

        // The grid is pushed by the game's own tick: a turn needs no broadcast of the whole room.
        return;
      case "snake_use":
        this.snake?.use(memberId);

        return;
      case "snake_again":
        await this.snake?.again();
        break;
      case "back":
        await this.release(memberId, { onlyIfIdle: true });
        this.atTable.delete(memberId);
        this.spectators.delete(memberId);
        await this.roulette?.leave(memberId);
        await this.snake?.leave(memberId);
        await this.dice?.leave(memberId);
        await this.poker?.depart(memberId);
        await this.endIfDeserted();

        break;
      case "buy_cosmetic": {
        if (!this.bank.cosmetics) throw new RoomError("game_closed");

        const owned = await this.bank.cosmetics.buy(
          this.guildId,
          memberId,
          message.slot,
          message.id,
          this.options.isDeveloper?.(memberId) ?? false,
        );

        this.clients.get(memberId)?.send({ type: "cosmetics", owned });
        await this.refreshWallet(memberId);
        break;
      }
      case "equip": {
        const owned = (await this.bank.cosmetics?.owned(this.guildId, memberId, this.options.isDeveloper?.(memberId) ?? false)) ?? [];
        const level = this.levels.get(memberId)?.level ?? 0;
        const look: Record<string, string> = {};

        for (const [slot, id] of Object.entries(message.look)) {
          const rule = cosmeticRule(slot, id);

          if (rule && canWear(rule, owned, level)) look[slot] = id;
        }

        this.looks.set(memberId, look);
        this.broadcastLooks();
        break;
      }
      case "react": {
        const now = Date.now();

        if (now - (this.lastReaction.get(memberId) ?? 0) < this.options.reactionGapMs) return;

        this.lastReaction.set(memberId, now);

        for (const client of this.clients.values()) {
          client.send({ type: "react", memberId, emoji: message.emoji });
        }

        return;
      }
      case "sit":
        this.table = sit(this.table, memberId);
        this.atTable.add(memberId);
        break;
      case "leave":
        await this.release(memberId);
        break;
      case "bet": {
        const seat = this.table.seats.find((current) => current.memberId === memberId);

        if (seat && seat.status !== "betting") throw new TableError("wrong_phase");

        // Validate against the table first so a refused bet is never debited.
        const next = placeBet(this.table, memberId, message.amount);

        await this.bank.stake(this.guildId, memberId, message.amount, this.key(memberId, "bet"));
        this.table = next;
        await this.refreshWallet(memberId);

        if (this.readyToDeal()) {
          await this.begin();
        } else {
          this.armBetWindow();
        }

        break;
      }
      case "hit":
        this.table = hit(this.table, memberId);
        await this.afterAction();
        break;
      case "stand":
        this.table = stand(this.table, memberId);
        await this.afterAction();
        break;
      case "double": {
        if (!canDoubleSeat(this.table, memberId)) throw new TableError("cannot_double");

        const seat = this.table.seats.find((current) => current.memberId === memberId)!;

        await this.bank.double(this.guildId, memberId, seat.bet, this.key(memberId, "double"));
        this.table = doubleDown(this.table, memberId);
        await this.refreshWallet(memberId);
        await this.afterAction();
        break;
      }
    }

    this.broadcast();
  }

  private pokerGame(): PokerGame {
    if (!this.poker?.active) throw new PokerGameError("game_closed");

    return this.poker;
  }

  /** Idempotency key of one ledger write: a retried action can never debit or pay twice. */
  private key(memberId: string, kind: "bet" | "double" | "out" | "refund"): string {
    return `bjt:${this.roundId}:${memberId}:${kind}`;
  }

  /** A stake already placed but not yet played is refunded when the player leaves. */
  private async release(memberId: string, options: { onlyIfIdle?: boolean } = {}): Promise<void> {
    const seat = this.table.seats.find((current) => current.memberId === memberId);

    if (!seat) return;

    // Leaving the screen mid-round must not forfeit a hand: it stays played, the seat is released at the next round.
    if (options.onlyIfIdle && this.table.phase !== "betting") return;

    if (seat.status === "ready") {
      await this.refund(memberId, seat.bet);
    }

    this.table = leave(this.table, memberId);
    await this.refreshWallet(memberId);

    // The one who held the table up has left: the others bet already.
    if (this.table.phase === "betting" && this.readyToDeal()) await this.begin();
  }

  private async refund(memberId: string, bet: number): Promise<void> {
    await this.bank.refund(this.guildId, memberId, bet, this.key(memberId, "refund")).catch((error: unknown) => {
      logger.error("Table refund failed", { guildId: this.guildId, memberId, error: messageOf(error) });
    });
  }

  private async refreshWallet(memberId: string): Promise<void> {
    const stamp = this.tick();

    this.setBalance(memberId, await this.bank.wallet(this.guildId, memberId), stamp);
  }

  private looksOfRoom(): Record<string, Record<string, string>> {
    return Object.fromEntries([...this.looks].filter(([id]) => this.clients.has(id)));
  }

  private sendLooks(memberId: string): void {
    this.clients.get(memberId)?.send({ type: "looks", looks: this.looksOfRoom() });
  }

  private broadcastLooks(): void {
    const message = { type: "looks", looks: this.looksOfRoom() } as const;

    for (const client of this.clients.values()) client.send(message);
  }

  private async sendCosmetics(memberId: string): Promise<void> {
    const owned = await this.bank.cosmetics?.owned(this.guildId, memberId, this.options.isDeveloper?.(memberId) ?? false).catch(() => null);

    if (owned) this.clients.get(memberId)?.send({ type: "cosmetics", owned });
  }

  private async refreshLevel(memberId: string): Promise<void> {
    const level = await this.bank.progress?.(this.guildId, memberId).catch(() => null);

    if (level) this.levels.set(memberId, level);
  }

  private async begin(): Promise<void> {
    this.clearTimer();
    this.table = startRoundWithDeck(this.table, this.options.deck());
    await this.afterAction();
  }

  private async afterAction(): Promise<void> {
    if (this.table.phase === "finished") {
      await this.finish();
    } else if (this.table.phase === "playing") {
      const member = this.currentMember();

      // A disconnected player must not make the others wait.
      if (member !== null && !this.clients.has(member)) {
        this.table = stand(this.table, member);
        await this.afterAction();
      } else {
        this.armTurn();
      }
    }
  }

  private async finish(): Promise<void> {
    this.clearTimer();
    this.table = playDealer(this.table);

    // A failed payout is logged, not thrown: one player's error must not stop the others from being paid.
    for (const result of settle(this.table)) {
      this.sessionNet.set(result.memberId, (this.sessionNet.get(result.memberId) ?? 0) + result.net);
      this.sessionNames.set(result.memberId, this.names.get(result.memberId) ?? "Joueur");
      await this.bank
        .pay(this.guildId, result.memberId, result.outcome, result.payout, this.key(result.memberId, "out"))
        .catch((error: unknown) => {
          logger.error("Table payout failed", { guildId: this.guildId, memberId: result.memberId, error: messageOf(error) });
        });
    }

    await Promise.all(
      this.table.seats.map((seat) =>
        Promise.all([this.refreshWallet(seat.memberId).catch(() => undefined), this.refreshLevel(seat.memberId)]),
      ),
    );
    this.arm(this.options.resultMs, () => this.startNextRound());
  }

  private async startNextRound(): Promise<void> {
    const connected = this.table.seats.filter((seat) => this.clients.has(seat.memberId));

    for (const seat of this.table.seats) {
      if (!this.clients.has(seat.memberId)) {
        this.names.delete(seat.memberId);
        this.balances.delete(seat.memberId);
        this.balanceRevs.delete(seat.memberId);
      }
    }

    this.table = nextRound({ ...this.table, seats: connected });
    this.roundId = this.options.newId();
    this.round += 1;
    this.broadcast();
    this.closeIfEmpty();
  }

  private armBetWindow(): void {
    if (this.timer) return;

    this.arm(this.options.betWindowMs, async () => {
      if (this.table.phase === "betting" && this.table.seats.some((seat) => seat.status === "ready")) {
        await this.begin();
        this.broadcast();
      }
    });
  }

  private armTurn(): void {
    const member = this.currentMember();

    if (member === null) return;

    this.arm(this.options.turnMs, async () => {
      if (this.table.phase === "playing" && this.currentMember() === member) {
        this.table = stand(this.table, member);
        await this.afterAction();
        this.broadcast();
      }
    });
  }

  private arm(delayMs: number, task: () => Promise<void>): void {
    this.clearTimer();
    this.deadline = {
      kind: this.table.phase === "finished" ? "result" : this.table.phase === "playing" ? "turn" : "bet",
      endsAt: Date.now() + delayMs,
      durationMs: delayMs,
    };
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.deadline = null;
      this.run(task).catch((error: unknown) => logger.error("Table timer failed", { guildId: this.guildId, error: messageOf(error) }));
    }, delayMs);
    this.timer.unref?.();
  }

  private clearTimer(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.deadline = null;
  }

  /**
   * Starts or cancels the lobby countdown as the votes and the number of connected members change. A countdown that
   * lost its majority (someone changed their mind, someone arrived) goes back to the vote.
   */
  private rehearseHall(): void {
    const winner = this.hall.winner(this.clients.size);

    if (this.hall.phase === "voting" && winner) {
      this.hall.launch(winner, Date.now() + this.options.launchMs);
      this.launchTimer = setTimeout(() => {
        this.run(async () => {
          this.hall.open();
          this.broadcast();
        }).catch(() => undefined);
      }, this.options.launchMs);
      this.launchTimer.unref?.();
    } else if (this.hall.phase === "launching" && !winner) {
      clearTimeout(this.launchTimer);
      this.hall.phase = "voting";
      this.hall.game = null;
      this.hall.launchAt = null;
    }
  }

  private hallFor(memberId: string): HallView {
    return {
      phase: this.hall.phase,
      members: [...this.clients.keys()].map((id) => ({
        memberId: id,
        name: this.names.get(id) ?? "Joueur",
        wallet: this.balances.get(id) ?? null,
        vote: this.hall.voteOf(id),
        playing: this.atTable.has(id),
        spectating: this.spectators.has(id),
      })),
      developers: [...this.clients.keys()].filter((id) => this.options.isDeveloper?.(id) ?? false),
      need: this.hall.need(this.clients.size),
      launchInMs: this.hall.launchAt === null ? null : Math.max(0, this.hall.launchAt - Date.now()),
      game: this.hall.game,
      you: memberId,
      level: this.levels.get(memberId) ?? null,
      watching: this.spectators.has(memberId) ? { target: this.spectators.get(memberId) ?? null } : null,
      news: NEWS,
    };
  }

  private broadcast(): void {
    for (const [memberId, client] of this.clients) {
      // A spectator receives the views of the player they follow, so their screen shows that player's game.
      const viewer = this.viewerOf(memberId);
      const table = tableViewFor(this.table, viewer, {
        names: this.names,
        balances: this.balances,
        balance: this.balances.get(viewer) ?? null,
        limits: this.limits,
        round: this.round,
        deadline: this.deadline && {
          kind: this.deadline.kind,
          remainingMs: Math.max(0, this.deadline.endsAt - Date.now()),
          durationMs: this.deadline.durationMs,
        },
        bench: [...this.atTable]
          .filter((id) => this.clients.has(id) && !this.table.seats.some((seat) => seat.memberId === id))
          .map((id) => ({ memberId: id, name: this.names.get(id) ?? "Joueur" })),
        level: this.levels.get(viewer) ?? null,
        ranking: [...this.sessionNet]
          .map(([id, net]) => ({ memberId: id, name: this.sessionNames.get(id) ?? "Joueur", net }))
          .sort((a, b) => b.net - a.net),
      });

      // The table goes last: a client that only knows the table still ends on it.
      client.send({ type: "hall", hall: this.hallFor(memberId) });
      client.send({ type: "table", table });

      if (this.roulette?.active) client.send({ type: "roulette", roulette: this.roulette.viewFor(viewer) });
      if (this.slots?.active) client.send({ type: "slots", slots: this.slots.viewFor(viewer) });
      if (this.snake?.active) client.send({ type: "snake", snake: this.snake.viewFor(memberId) });
      if (this.dice?.active) client.send({ type: "dice", dice: this.dice.viewFor(viewer) });
      // Never `viewer`: a spectator who follows a player must not receive that player's hole cards.
      if (this.poker?.active) client.send({ type: "poker", poker: this.poker.viewFor(memberId) });
    }
  }

  private closeIfEmpty(): void {
    if (this.isEmpty) {
      this.clearTimer();
      this.stopWalletSync();
      this.onEmpty();
    }
  }
}

export type RoomSnapshot = Readonly<{
  guildId: string;
  channelId: string;
  game: GameId | null;
  phase: "voting" | "launching" | "open";
  members: number;
  players: number;
  spectators: number;
  openedAt: Date;
}>;

export class TableRegistry {
  private readonly rooms = new Map<string, TableRoom>();

  constructor(
    private readonly bank: TableBank,
    private readonly options: RoomOptions,
  ) {}

  room(guildId: string, channelId: string): TableRoom {
    const key = `${guildId}:${channelId}`;
    let room = this.rooms.get(key);

    if (!room) {
      room = new TableRoom(guildId, channelId, this.bank, this.options, () => this.rooms.delete(key));
      this.rooms.set(key, room);
    }

    return room;
  }

  /** Forwards a wallet change to the open rooms of that server, so connected players see it without a re-read. */
  walletChanged(guildId: string, memberId: string, wallet: number): void {
    for (const [key, room] of this.rooms) {
      if (key.startsWith(`${guildId}:`)) room.walletChanged(memberId, wallet);
    }
  }

  get size(): number {
    return this.rooms.size;
  }

  snapshots(): RoomSnapshot[] {
    return [...this.rooms.values()].map((room) => room.snapshot());
  }

  async abortAll(): Promise<void> {
    await Promise.all([...this.rooms.values()].map((room) => room.abort()));
    this.rooms.clear();
  }
}
