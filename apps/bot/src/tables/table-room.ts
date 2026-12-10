import { shuffledDeck, type Card, type Outcome } from "@/domain/casino/blackjack.ts";
import type { Random } from "@/domain/casino/casino-rules.ts";
import {
  TableError,
  canDoubleSeat,
  doubleDown,
  emptyTable,
  everyoneReady,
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
import { EconomyError } from "@/domain/economy/economy-error.ts";
import { logger } from "@/shared/logger.ts";
import type { ClientMessage, ErrorCode, ServerMessage } from "@sakutina/activity-protocol";
import { tableViewFor } from "./table-view.ts";

/** The coins side of a table: backed by the bot's casino in production, by an in-memory fake in tests. */
export interface TableBank {
  limits(guildId: string): Promise<Readonly<{ enabled: boolean; min: number; max: number }>>;
  wallet(guildId: string, memberId: string): Promise<number>;
  stake(guildId: string, memberId: string, bet: number, key: string): Promise<void>;
  double(guildId: string, memberId: string, bet: number, key: string): Promise<void>;
  pay(guildId: string, memberId: string, outcome: Outcome, payout: number, key: string): Promise<void>;
  refund(guildId: string, memberId: string, bet: number, key: string): Promise<void>;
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
}>;

export const defaultRoomOptions = (random: Random): RoomOptions => ({
  betWindowMs: 20_000,
  turnMs: 30_000,
  resultMs: 8_000,
  deck: () => shuffledDeck(random),
  newId: () => crypto.randomUUID(),
});

const ECONOMY_CODES: ReadonlySet<string> = new Set(["insufficient_funds", "bet_limits", "game_closed", "casino_limit"]);

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

function errorCodeOf(error: unknown): ErrorCode {
  if (error instanceof TableError) return error.code;
  if (error instanceof EconomyError && ECONOMY_CODES.has(error.code)) return error.code as ErrorCode;

  logger.error("Table action failed", { error: messageOf(error) });

  return "internal";
}

/**
 * The table of one voice channel. Every action goes through a queue, one at a time, so two simultaneous clicks can
 * never interleave around a debit. The server is the only judge: clients send intents and only ever receive
 * `tableViewFor` (never the remaining deck or the dealer's hole card).
 */
export class TableRoom {
  private table: Table = emptyTable();
  private roundId: string;
  private readonly clients = new Map<string, Client>();
  private readonly names = new Map<string, string>();
  private readonly balances = new Map<string, number>();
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
  }

  get state(): Table {
    return this.table;
  }

  get isEmpty(): boolean {
    return this.clients.size === 0 && this.table.seats.length === 0;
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
      const [limits, wallet] = await Promise.all([this.bank.limits(this.guildId), this.bank.wallet(this.guildId, memberId)]);

      this.limits = { min: limits.min, max: limits.max };
      this.balances.set(memberId, wallet);
      this.broadcast();
    });
  }

  /**
   * `client` identifies the closing connection: after a reconnect the old socket closes late and must not evict the
   * new one.
   */
  disconnect(memberId: string, client?: Client): Promise<void> {
    return this.run(async () => {
      if (client && this.clients.get(memberId) !== client) return;

      this.clients.delete(memberId);

      if (this.table.phase === "betting") {
        await this.release(memberId);
      } else if (this.table.phase === "playing" && this.currentMember() === memberId) {
        this.table = stand(this.table, memberId);
        await this.afterAction();
      }

      this.broadcast();
      this.closeIfEmpty();
    });
  }

  handle(memberId: string, message: ClientMessage): Promise<void> {
    return this.run(async () => {
      try {
        await this.dispatch(memberId, message);
      } catch (error) {
        this.clients.get(memberId)?.send({ type: "error", code: errorCodeOf(error) });
      }
    });
  }

  /** Bot shutdown: stakes of an unfinished round go back to their owners. Idempotent through the refund keys. */
  abort(): Promise<void> {
    return this.run(async () => {
      this.clearTimer();

      if (this.table.phase !== "finished") {
        await Promise.all(this.table.seats.filter((seat) => seat.bet > 0).map((seat) => this.refund(seat.memberId, seat.bet)));
      }

      this.table = emptyTable();
    });
  }

  private currentMember(): string | null {
    return this.table.turn === null ? null : (this.table.seats[this.table.turn]?.memberId ?? null);
  }

  private async dispatch(memberId: string, message: ClientMessage): Promise<void> {
    switch (message.type) {
      case "sit":
        this.table = sit(this.table, memberId);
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

        if (everyoneReady(this.table)) {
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

  /** Idempotency key of one ledger write: a retried action can never debit or pay twice. */
  private key(memberId: string, kind: "bet" | "double" | "out" | "refund"): string {
    return `bjt:${this.roundId}:${memberId}:${kind}`;
  }

  /** A stake already placed but not yet played is refunded when the player leaves. */
  private async release(memberId: string): Promise<void> {
    const seat = this.table.seats.find((current) => current.memberId === memberId);

    if (!seat) return;

    if (seat.status === "ready") {
      await this.refund(memberId, seat.bet);
    }

    this.table = leave(this.table, memberId);
    await this.refreshWallet(memberId);
  }

  private async refund(memberId: string, bet: number): Promise<void> {
    await this.bank.refund(this.guildId, memberId, bet, this.key(memberId, "refund")).catch((error: unknown) => {
      logger.error("Table refund failed", { guildId: this.guildId, memberId, error: messageOf(error) });
    });
  }

  private async refreshWallet(memberId: string): Promise<void> {
    this.balances.set(memberId, await this.bank.wallet(this.guildId, memberId));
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
      await this.bank.pay(this.guildId, result.memberId, result.outcome, result.payout, this.key(result.memberId, "out")).catch((error: unknown) => {
        logger.error("Table payout failed", { guildId: this.guildId, memberId: result.memberId, error: messageOf(error) });
      });
    }

    await Promise.all(this.table.seats.map((seat) => this.refreshWallet(seat.memberId).catch(() => undefined)));
    this.arm(this.options.resultMs, () => this.startNextRound());
  }

  private async startNextRound(): Promise<void> {
    const connected = this.table.seats.filter((seat) => this.clients.has(seat.memberId));

    for (const seat of this.table.seats) {
      if (!this.clients.has(seat.memberId)) {
        this.names.delete(seat.memberId);
        this.balances.delete(seat.memberId);
      }
    }

    this.table = nextRound({ ...this.table, seats: connected });
    this.roundId = this.options.newId();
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
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.run(task).catch((error: unknown) => logger.error("Table timer failed", { guildId: this.guildId, error: messageOf(error) }));
    }, delayMs);
    this.timer.unref?.();
  }

  private clearTimer(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  private broadcast(): void {
    for (const [memberId, client] of this.clients) {
      const table = tableViewFor(this.table, memberId, { names: this.names, balance: this.balances.get(memberId) ?? null, limits: this.limits });

      client.send({ type: "table", table });
    }
  }

  private closeIfEmpty(): void {
    if (this.isEmpty) {
      this.clearTimer();
      this.onEmpty();
    }
  }
}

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

  get size(): number {
    return this.rooms.size;
  }

  async abortAll(): Promise<void> {
    await Promise.all([...this.rooms.values()].map((room) => room.abort()));
    this.rooms.clear();
  }
}
