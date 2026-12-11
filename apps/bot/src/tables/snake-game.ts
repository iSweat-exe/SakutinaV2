import { GRID_H, GRID_W, ROUND_MS, SnakeRound, rank, shares, type RoundEvent } from "@/domain/casino/snake.ts";
import { logger } from "@/shared/logger.ts";
import type {
  Deadline,
  ErrorCode,
  LevelView,
  ServerMessage,
  SnakeFeedEntry,
  SnakeFinalRow,
  SnakePop,
  SnakeView,
} from "@sakutina/activity-protocol";

/** The coins side of Snake Battle: every stake goes into one pot that the winner takes. */
export interface SnakeBank {
  limits(guildId: string): Promise<Readonly<{ min: number; max: number }>>;
  stake(guildId: string, memberId: string, bet: number, key: string): Promise<void>;
  pay(guildId: string, memberId: string, payout: number, key: string): Promise<void>;
  refund(guildId: string, memberId: string, bet: number, key: string): Promise<void>;
}

export type SnakeOptions = Readonly<{
  /** Once two players are ready, the others have this long before the match starts without them. */
  betMs: number;
  /** One step of the 3, 2, 1 countdown (the last one, "go", lasts `goMs`). */
  countMs: number;
  goMs: number;
  /** How long the banner of a finished round stays. */
  roundEndMs: number;
  /** Simulation step. */
  tickMs: number;
  random: () => number;
  newId: () => string;
}>;

export class SnakeError extends Error {
  constructor(readonly code: ErrorCode) {
    super(code);
  }
}

export interface SnakeHost {
  readonly guildId: string;
  /** Members whose screen is the game. */
  participants(): readonly string[];
  /** Everyone who should see the game live: players at the table and spectators. */
  audience(): readonly string[];
  nameOf(memberId: string): string;
  walletOf(memberId: string): number | null;
  levelOf(memberId: string): LevelView | null;
  refreshWallet(memberId: string): Promise<void>;
  send(memberId: string, message: ServerMessage): void;
  enqueue(task: () => Promise<void>): Promise<void>;
  broadcast(): void;
}

export const SNAKE_BETS: readonly number[] = [10, 25, 50, 100];
export const SNAKE_MAX_PLAYERS = 8;
export const SNAKE_ROUNDS = 3;
const FEED = 7;
const POP_MS = 700;

type Match = {
  readonly id: string;
  /** In seat order: the index is the colour slot. */
  readonly players: string[];
  readonly bet: number;
  readonly wins: Map<string, number>;
  readonly kills: Map<string, number>;
  readonly left: Set<string>;
};

/**
 * Snake Battle of a voice channel: 2 to 8 players put the same stake in a pot and play up to three rounds on a shared
 * grid, the server being the only judge of every move. Each round is played by `domain/casino/snake.ts`; this class
 * owns the match: stakes, countdown, rounds, ranking and the single payout of the pot.
 */
export class SnakeGame {
  private running = false;
  private phase: SnakeView["phase"] = "bet";
  private matchId: string;
  private match: Match | null = null;
  private round: SnakeRound | null = null;
  private roundNo = 1;
  private count: number | null = null;
  private roundResult: SnakeView["roundResult"] = null;
  private final: SnakeFinalRow[] | null = null;
  private readonly ready = new Map<string, number>();
  private feed: SnakeFeedEntry[] = [];
  private pops: (SnakePop & { at: number })[] = [];
  private seq = 0;
  private deadline: { kind: Deadline["kind"]; endsAt: number; durationMs: number } | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private loop: ReturnType<typeof setInterval> | undefined;
  private ticking = false;
  private last = 0;
  private signature = "";
  private limits = { min: 10, max: 100 };

  constructor(
    private readonly host: SnakeHost,
    private readonly bank: SnakeBank,
    private readonly options: SnakeOptions,
  ) {
    this.matchId = options.newId();
  }

  get active(): boolean {
    return this.running;
  }

  private key(memberId: string, kind: "bet" | "out" | "refund"): string {
    return `snk:${this.matchId}:${memberId}:${kind}`;
  }

  async enter(): Promise<void> {
    if (this.running) return;

    this.limits = await this.bank.limits(this.host.guildId);
    this.running = true;
    this.resetToBet();
  }

  /** Commits the stake. The first player fixes the amount; the others must put the same. */
  async commit(memberId: string, bet: number): Promise<void> {
    if (this.phase !== "bet" || this.match !== null) throw new SnakeError("wrong_phase");
    if (this.ready.has(memberId)) throw new SnakeError("seated");
    if (!SNAKE_BETS.includes(bet) || bet < this.limits.min || bet > this.limits.max) throw new SnakeError("bad_bet");

    const fixed = this.fixedBet();

    if (fixed !== null && fixed !== bet) throw new SnakeError("bad_bet");
    if (this.ready.size >= SNAKE_MAX_PLAYERS) throw new SnakeError("full");
    // A lone player has nobody to play against: nothing is debited for a match that cannot start.
    if (this.host.participants().length < 2) throw new SnakeError("need_players");

    await this.bank.stake(this.host.guildId, memberId, bet, this.key(memberId, "bet"));
    this.ready.set(memberId, bet);
    await this.host.refreshWallet(memberId);
    await this.maybeStart();
  }

  async uncommit(memberId: string): Promise<void> {
    if (this.phase !== "bet" || this.match !== null) throw new SnakeError("wrong_phase");

    await this.release(memberId);
  }

  /** The stake of a match already played out is over: a new match opens the betting again. */
  async again(): Promise<void> {
    if (this.phase === "final") this.resetToBet();
  }

  turn(memberId: string, dir: 0 | 1 | 2 | 3): void {
    if (this.phase === "play") this.round?.turn(memberId, dir);
  }

  use(memberId: string): void {
    if (this.phase !== "play" || !this.round) return;

    for (const event of this.round.use(memberId)) this.record(event);
  }

  /** A member left the game screen (or the voice channel). */
  async leave(memberId: string): Promise<void> {
    if (this.match === null) {
      if (this.phase === "bet") {
        await this.release(memberId);
        await this.maybeStart();
      }

      return;
    }

    if (!this.match.players.includes(memberId) || this.match.left.has(memberId)) return;

    // A player who walks away mid-match forfeits: the snake vanishes and the stake stays in the pot.
    if (this.phase !== "final") {
      this.match.left.add(memberId);
      this.round?.eliminate(memberId);
    }

    if (this.phase === "final" && this.host.participants().length === 0) {
      this.stop();
    } else if (this.phase !== "final" && this.host.participants().filter((id) => this.match?.players.includes(id)).length === 0) {
      await this.finishMatch();
    }
  }

  /** Bot shutdown: the stakes of a match that has not paid yet go back to their owners. */
  async abort(): Promise<void> {
    this.clearTimer();
    this.stopLoop();

    if (this.phase !== "final") {
      const stakes = this.match ? this.match.players.map((id): [string, number] => [id, this.match!.bet]) : [...this.ready];

      await Promise.all(stakes.map(([memberId, bet]) => this.refund(memberId, bet)));
    }

    this.ready.clear();
    this.match = null;
    this.running = false;
  }

  /** Nobody is on the game screen any more: the room closes it. */
  stop(): void {
    this.clearTimer();
    this.stopLoop();
    this.running = false;
    this.match = null;
    this.round = null;
    this.ready.clear();
    this.final = null;
    this.phase = "bet";
  }

  private fixedBet(): number | null {
    return this.ready.values().next().value ?? null;
  }

  private resetToBet(): void {
    this.clearTimer();
    this.stopLoop();
    this.phase = "bet";
    this.match = null;
    this.round = null;
    this.roundNo = 1;
    this.count = null;
    this.roundResult = null;
    this.final = null;
    this.feed = [];
    this.pops = [];
    this.ready.clear();
    this.matchId = this.options.newId();
    this.host.broadcast();
  }

  private async release(memberId: string): Promise<void> {
    const bet = this.ready.get(memberId);

    if (bet === undefined) return;

    await this.refund(memberId, bet);
    this.ready.delete(memberId);
    await this.host.refreshWallet(memberId);

    if (this.ready.size < 2) this.clearTimer();
  }

  private async refund(memberId: string, bet: number): Promise<void> {
    await this.bank.refund(this.host.guildId, memberId, bet, this.key(memberId, "refund")).catch((error: unknown) => {
      logger.error("Snake refund failed", {
        guildId: this.host.guildId,
        memberId,
        error: error instanceof Error ? error.message : String(error),
      });
    });
  }

  /** Two players or more are ready: everyone present who can still play is asked, then the match goes without the others. */
  private async maybeStart(): Promise<void> {
    if (this.phase !== "bet" || this.match !== null || this.ready.size < 2) return;

    const waiting = this.host
      .participants()
      .filter((id) => !this.ready.has(id) && (this.host.walletOf(id) ?? Number.POSITIVE_INFINITY) >= (this.fixedBet() ?? this.limits.min));

    if (waiting.length === 0) {
      await this.startMatch();
    } else if (!this.timer) {
      this.arm("bet", this.options.betMs, () => this.startMatch());
    }
  }

  private async startMatch(): Promise<void> {
    if (this.match !== null || this.ready.size < 2) return;

    this.clearTimer();

    const players = [...this.ready.keys()].slice(0, SNAKE_MAX_PLAYERS);
    const bet = this.fixedBet() ?? this.limits.min;

    this.match = {
      id: this.matchId,
      players,
      bet,
      wins: new Map(players.map((id) => [id, 0])),
      kills: new Map(players.map((id) => [id, 0])),
      left: new Set(),
    };
    // Someone who is no longer on the screen forfeits from the start.
    for (const id of players) if (!this.host.participants().includes(id)) this.match.left.add(id);

    this.roundNo = 1;
    this.startRound();
  }

  private startRound(): void {
    const match = this.match!;

    this.round = new SnakeRound(match.players, this.options.random);

    for (const id of match.left) this.round.eliminate(id);

    this.roundResult = null;
    this.feed = [];
    this.pops = [];
    this.phase = "count";
    this.count = 3;
    this.signature = "";
    this.host.broadcast();
    this.arm("turn", this.options.countMs, () => this.nextCount());
  }

  private async nextCount(): Promise<void> {
    if (this.phase !== "count" || this.count === null) return;

    this.count -= 1;
    this.host.broadcast();

    if (this.count > 0) {
      this.arm("turn", this.options.countMs, () => this.nextCount());
    } else {
      this.arm("turn", this.options.goMs, async () => {
        this.phase = "play";
        this.count = null;
        this.last = Date.now();
        this.startLoop();
        this.host.broadcast();
      });
    }
  }

  private startLoop(): void {
    this.stopLoop();
    this.loop = setInterval(() => {
      if (this.ticking) return;

      this.ticking = true;
      this.host
        .enqueue(() => this.tick())
        .catch((error: unknown) =>
          logger.error("Snake tick failed", { guildId: this.host.guildId, error: error instanceof Error ? error.message : String(error) }),
        )
        .finally(() => {
          this.ticking = false;
        });
    }, this.options.tickMs);
    this.loop.unref?.();
  }

  private stopLoop(): void {
    clearInterval(this.loop);
    this.loop = undefined;
    this.ticking = false;
  }

  private async tick(): Promise<void> {
    if (this.phase !== "play" || !this.round) return;

    const now = Date.now();
    const events = this.round.advance(now - this.last);

    this.last = now;

    for (const event of events) this.record(event);

    this.pops = this.pops.filter((pop) => now - pop.at < POP_MS);

    const outcome = this.round.outcome();

    if (outcome.over) {
      await this.endRound(outcome.winner, outcome.reason);

      return;
    }

    this.push();
  }

  private record(event: RoundEvent): void {
    const match = this.match;
    const now = Date.now();

    if (event.type === "kill") {
      this.pops.push({ id: ++this.seq, x: event.x, y: event.y, kind: "kill", at: now });
      this.feed = [{ id: ++this.seq, victim: event.victim, killer: event.killer, how: event.how }, ...this.feed].slice(0, FEED);

      if (match && event.killer) match.kills.set(event.killer, (match.kills.get(event.killer) ?? 0) + 1);
    } else if (event.type === "use") {
      const head = this.round?.snake(event.memberId)?.cells[0];

      if (head) this.pops.push({ id: ++this.seq, x: head.x, y: head.y, kind: "use", at: now });
    } else if (event.type === "pick" && (event.kind === "slow" || event.kind === "inv")) {
      const head = this.round?.snake(event.memberId)?.cells[0];

      if (head) this.pops.push({ id: ++this.seq, x: head.x, y: head.y, kind: "mal", at: now });
    } else if (event.type === "wrap") {
      const head = this.round?.snake(event.memberId)?.cells[0];

      if (head) this.pops.push({ id: ++this.seq, x: head.x, y: head.y, kind: "wrap", at: now });
    }
  }

  private async endRound(winner: string | null, reason: "last" | "time" | "none"): Promise<void> {
    const match = this.match!;

    this.stopLoop();
    this.phase = "roundend";
    this.roundResult = { winner, reason };

    if (winner) match.wins.set(winner, (match.wins.get(winner) ?? 0) + 1);

    this.host.broadcast();
    this.arm("result", this.options.roundEndMs, async () => {
      const staying = match.players.filter((id) => !match.left.has(id));

      if (this.roundNo < SNAKE_ROUNDS && staying.length >= 2) {
        this.roundNo += 1;
        this.startRound();
      } else {
        await this.finishMatch();
      }
    });
  }

  /** Ranks the players and pays the pot once: whoever is level at the top shares it. */
  private async finishMatch(): Promise<void> {
    const match = this.match;

    if (!match || this.phase === "final") return;

    this.clearTimer();
    this.stopLoop();

    const standings = match.players.map((id) => ({ memberId: id, wins: match.wins.get(id) ?? 0, kills: match.kills.get(id) ?? 0 }));
    // Whoever left is ranked below everyone who stayed, but only if somebody stayed.
    const stayers = standings.filter((entry) => !match.left.has(entry.memberId));
    const ranked = rank(stayers.length > 0 ? stayers : standings);
    const quitters = standings.filter((entry) => !stayers.includes(entry) && stayers.length > 0);
    const order = [...ranked.order, ...rank(quitters).order];
    const pot = match.bet * match.players.length;
    const split = shares(pot, ranked.top.length);
    const pay = new Map(ranked.top.map((entry, i) => [entry.memberId, split[i] ?? 0]));

    this.final = order.map((entry, i) => ({
      memberId: entry.memberId,
      rank: i + 1,
      wins: entry.wins,
      kills: entry.kills,
      pay: pay.get(entry.memberId) ?? 0,
    }));
    this.phase = "final";
    this.round = null;

    // A failed payout is logged, not thrown: one player's error must not stop the others from being paid.
    for (const [memberId, payout] of pay) {
      if (payout <= 0) continue;

      await this.bank.pay(this.host.guildId, memberId, payout, this.key(memberId, "out")).catch((error: unknown) => {
        logger.error("Snake payout failed", {
          guildId: this.host.guildId,
          memberId,
          error: error instanceof Error ? error.message : String(error),
        });
      });
    }

    await Promise.all(match.players.map((id) => this.host.refreshWallet(id).catch(() => undefined)));

    if (this.host.participants().length === 0) {
      this.stop();

      return;
    }

    this.host.broadcast();
  }

  private arm(kind: Deadline["kind"], delayMs: number, task: () => Promise<void>): void {
    this.clearTimer();
    this.deadline = { kind, endsAt: Date.now() + delayMs, durationMs: delayMs };
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.deadline = null;
      this.host
        .enqueue(task)
        .catch((error: unknown) =>
          logger.error("Snake timer failed", { guildId: this.host.guildId, error: error instanceof Error ? error.message : String(error) }),
        );
    }, delayMs);
    this.timer.unref?.();
  }

  private clearTimer(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.deadline = null;
  }

  /** Sends the live state to the audience, skipping a step that changed nothing on the grid. */
  private push(): void {
    const round = this.round;

    if (!round) return;

    const signature = JSON.stringify([
      round.snakes.map((s) => [s.cells.length, s.cells[0], s.held, s.fx.speed > 0, s.fx.slow > 0, s.fx.inv > 0]),
      round.items.length,
      this.pops.length,
      this.pops.at(-1)?.id,
      this.feed[0]?.id,
      Math.ceil(round.timeLeft / 1000),
    ]);
    const moved = JSON.stringify(round.snakes.map((s) => s.cells));

    if (signature + moved === this.signature) return;

    this.signature = signature + moved;

    for (const id of this.host.audience()) this.host.send(id, { type: "snake", snake: this.viewFor(id) });
  }

  viewFor(memberId: string): SnakeView {
    const match = this.match;
    const round = this.round;
    const ids = match ? match.players : [...new Set([...this.host.participants(), ...this.ready.keys()])];

    return {
      phase: this.phase,
      round: this.roundNo,
      rounds: SNAKE_ROUNDS,
      grid: { w: GRID_W, h: GRID_H },
      you: memberId,
      balance: this.host.walletOf(memberId),
      bets: SNAKE_BETS.filter((bet) => bet >= this.limits.min && bet <= this.limits.max),
      bet: match ? match.bet : this.fixedBet(),
      pot: match ? match.bet * match.players.length : [...this.ready.values()].reduce((sum, bet) => sum + bet, 0),
      present: this.host.participants().length,
      players: ids.map((id, slot) => {
        const snake = round?.snake(id);

        return {
          memberId: id,
          name: this.host.nameOf(id),
          wallet: this.host.walletOf(id),
          slot,
          ready: this.ready.has(id) || match !== null,
          wins: match?.wins.get(id) ?? 0,
          kills: match?.kills.get(id) ?? 0,
          alive: snake?.alive ?? false,
          left: match?.left.has(id) ?? false,
          held: snake?.held ?? null,
          fx: { speed: Math.ceil(snake?.fx.speed ?? 0), slow: Math.ceil(snake?.fx.slow ?? 0), inv: Math.ceil(snake?.fx.inv ?? 0) },
        };
      }),
      snakes: (round?.snakes ?? [])
        .filter((snake) => snake.alive)
        .map((snake) => ({ memberId: snake.id, dir: snake.dir, cells: snake.cells.map((cell) => [cell.x, cell.y] as const) })),
      items: round?.items ?? [],
      pops: this.pops.map(({ at: _at, ...pop }) => pop),
      feed: this.feed,
      count: this.count,
      timeLeftMs: round ? Math.ceil(round.timeLeft) : ROUND_MS,
      roundResult: this.roundResult,
      final: this.final,
      deadline: this.deadline && {
        kind: this.deadline.kind,
        remainingMs: Math.max(0, this.deadline.endsAt - Date.now()),
        durationMs: this.deadline.durationMs,
      },
      limits: this.limits,
      level: this.host.levelOf(memberId),
    };
  }
}
