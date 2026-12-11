import {
  MAX_SPOT_PAYOUT,
  MAX_TABLE_EXPOSURE,
  SPOTS,
  averageEdge,
  checkSlip,
  exposureOf,
  payoutOf,
  spotMax,
  totalOf,
  worstMultiple,
  type Slip,
  type Throw,
} from "@/domain/casino/dice-table.ts";
import { logger } from "@/shared/logger.ts";
import type { Deadline, DiceView, ErrorCode, LevelView } from "@sakutina/activity-protocol";

/** The coins side of the dice: backed by the bot's casino in production, by an in-memory fake in tests. */
export interface DiceBank {
  limits(guildId: string): Promise<Readonly<{ enabled: boolean; min: number; max: number }>>;
  stake(guildId: string, memberId: string, total: number, worstMultiple: number, key: string): Promise<void>;
  pay(guildId: string, memberId: string, payout: number, key: string): Promise<void>;
  refund(guildId: string, memberId: string, total: number, key: string): Promise<void>;
}

export type DiceOptions = Readonly<{
  /** Time to place a slip before the dice are thrown. */
  betMs: number;
  /** The dice roll this long; the bets pay when they stop. */
  rollMs: number;
  /** How long the result stays on screen. */
  resultMs: number;
  roll: () => Throw;
  newId: () => string;
}>;

export class DiceError extends Error {
  constructor(readonly code: ErrorCode) {
    super(code);
  }
}

/** What the dice need from the room that hosts them: who is here, and a serialised queue. */
export interface DiceHost {
  readonly guildId: string;
  /** Members whose screen is the dice. */
  participants(): readonly string[];
  nameOf(memberId: string): string;
  walletOf(memberId: string): number | null;
  levelOf(memberId: string): LevelView | null;
  refreshWallet(memberId: string): Promise<void>;
  /** Runs `task` after the room's current work, one at a time. */
  enqueue(task: () => Promise<void>): Promise<void>;
  broadcast(): void;
}

const HISTORY = 12;

/**
 * One throw per round for everyone at the table. A slip is committed in one go (`ready`) and staked as one amount;
 * unready slips are never staked, so nothing is owed for them. The dice are drawn when they are thrown and the bets
 * pay when they stop. The sum the casino could lose on one throw is capped for the whole table (`MAX_TABLE_EXPOSURE`),
 * since everybody wins or loses on the same throw.
 */
export class DiceGame {
  private phase: DiceView["phase"] = "bet";
  private running = false;
  private round = 1;
  private roundId: string;
  private dice: Throw | null = null;
  private history: number[] = [];
  private readonly slips = new Map<string, Slip>();
  private readonly nets = new Map<string, number>();
  private deadline: { kind: Deadline["kind"]; endsAt: number; durationMs: number } | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private limits = { min: 10, max: 500 };

  constructor(
    private readonly host: DiceHost,
    private readonly bank: DiceBank,
    private readonly options: DiceOptions,
  ) {
    this.roundId = options.newId();
  }

  get active(): boolean {
    return this.running;
  }

  private key(memberId: string, kind: "bet" | "out" | "refund"): string {
    return `dct:${this.roundId}:${memberId}:${kind}`;
  }

  /** Someone arrived at the table: the first one starts the betting window. */
  async enter(): Promise<void> {
    if (this.running) return;

    this.limits = await this.bank.limits(this.host.guildId).then(({ min, max }) => ({ min, max }));
    this.running = true;
    this.startRound();
  }

  async ready(memberId: string, slip: Slip): Promise<void> {
    if (this.phase !== "bet") throw new DiceError("wrong_phase");

    if (this.slips.has(memberId)) throw new DiceError("seated");

    const bad = checkSlip(slip, this.limits);

    if (bad === "empty") throw new DiceError("no_slip");
    if (bad) throw new DiceError(bad);

    if (exposureOf([...this.slips.values(), slip]) > MAX_TABLE_EXPOSURE) throw new DiceError("table_full");

    // Validated first, then debited: a refused slip is never staked.
    await this.bank.stake(this.host.guildId, memberId, totalOf(slip), worstMultiple(slip), this.key(memberId, "bet"));
    this.slips.set(memberId, { ...slip });
    await this.host.refreshWallet(memberId);

    if (this.waitingFor().length === 0) {
      await this.throwDice();
    }
  }

  /** Participants still expected to bet: someone who cannot cover the minimum is not holding the dice up. */
  private waitingFor(): string[] {
    return this.host
      .participants()
      .filter((id) => !this.slips.has(id) && (this.host.walletOf(id) ?? Number.POSITIVE_INFINITY) >= this.limits.min);
  }

  async unready(memberId: string): Promise<void> {
    if (this.phase !== "bet") throw new DiceError("wrong_phase");

    await this.release(memberId);
  }

  /** Leaving during the betting window gives the stake back; once the dice are thrown the slip simply stays in play. */
  async leave(memberId: string): Promise<void> {
    if (this.phase === "bet") await this.release(memberId);

    if (this.host.participants().length === 0) {
      this.stop();
    } else if (this.phase === "bet" && this.slips.size > 0 && this.waitingFor().length === 0) {
      await this.throwDice();
    }
  }

  /** Bot shutdown: staked slips of an unfinished throw go back to their owners. */
  async abort(): Promise<void> {
    this.clearTimer();

    if (this.phase !== "result") {
      await Promise.all([...this.slips].map(([memberId, slip]) => this.refund(memberId, totalOf(slip))));
    }

    this.slips.clear();
    this.running = false;
  }

  private async release(memberId: string): Promise<void> {
    const slip = this.slips.get(memberId);

    if (!slip) return;

    await this.refund(memberId, totalOf(slip));
    this.slips.delete(memberId);
    await this.host.refreshWallet(memberId);
  }

  private async refund(memberId: string, total: number): Promise<void> {
    await this.bank.refund(this.host.guildId, memberId, total, this.key(memberId, "refund")).catch((error: unknown) => {
      logger.error("Dice refund failed", {
        guildId: this.host.guildId,
        memberId,
        error: error instanceof Error ? error.message : String(error),
      });
    });
  }

  private startRound(): void {
    this.phase = "bet";
    this.dice = null;
    this.nets.clear();
    this.slips.clear();
    this.roundId = this.options.newId();
    this.arm("bet", this.options.betMs, () => this.throwDice());
    this.host.broadcast();
  }

  private async throwDice(): Promise<void> {
    if (this.phase !== "bet") return;

    this.clearTimer();

    // Nobody committed a slip: nothing is thrown for an empty table.
    if (this.slips.size === 0) {
      this.startRound();

      return;
    }

    this.phase = "roll";
    this.dice = this.options.roll();
    this.arm("result", this.options.rollMs, () => this.land());
    this.host.broadcast();
  }

  private async land(): Promise<void> {
    const dice = this.dice ?? [1, 1];

    // A failed payout is logged, not thrown: one player's error must not stop the others from being paid.
    for (const [memberId, slip] of this.slips) {
      const payout = payoutOf(slip, dice);

      this.nets.set(memberId, payout - totalOf(slip));
      await this.bank.pay(this.host.guildId, memberId, payout, this.key(memberId, "out")).catch((error: unknown) => {
        logger.error("Dice payout failed", {
          guildId: this.host.guildId,
          memberId,
          error: error instanceof Error ? error.message : String(error),
        });
      });
    }

    await Promise.all([...this.slips.keys()].map((memberId) => this.host.refreshWallet(memberId).catch(() => undefined)));
    this.history = [dice[0] + dice[1], ...this.history].slice(0, HISTORY);
    this.phase = "result";
    this.arm("result", this.options.resultMs, async () => {
      this.round += 1;

      if (this.host.participants().length === 0) {
        this.stop();
      } else {
        this.startRound();
      }
    });
    this.host.broadcast();
  }

  private stop(): void {
    this.clearTimer();
    this.running = false;
    this.slips.clear();
    this.phase = "bet";
    this.dice = null;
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
          logger.error("Dice timer failed", { guildId: this.host.guildId, error: error instanceof Error ? error.message : String(error) }),
        );
    }, delayMs);
    this.timer.unref?.();
  }

  private clearTimer(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.deadline = null;
  }

  viewFor(memberId: string): DiceView {
    const ids = [...new Set([...this.host.participants(), ...this.slips.keys()])];

    return {
      phase: this.phase,
      round: this.round,
      history: this.history,
      dice: this.dice,
      deadline: this.deadline && {
        kind: this.deadline.kind,
        remainingMs: Math.max(0, this.deadline.endsAt - Date.now()),
        durationMs: this.deadline.durationMs,
      },
      players: ids.map((id) => {
        const slip = this.slips.get(id);

        return {
          memberId: id,
          name: this.host.nameOf(id),
          wallet: this.host.walletOf(id),
          ready: slip !== undefined,
          total: slip ? totalOf(slip) : 0,
          net: this.phase === "result" ? (this.nets.get(id) ?? null) : null,
        };
      }),
      mine: this.slips.get(memberId) ?? null,
      you: memberId,
      balance: this.host.walletOf(memberId),
      limits: this.limits,
      spots: SPOTS.map((spot) => ({ id: spot.id, mult: spot.mult10 / 10, max: spotMax(spot) })),
      maxWin: MAX_SPOT_PAYOUT,
      edgePct: Math.round(averageEdge() * 1000) / 10,
      level: this.host.levelOf(memberId),
    };
  }
}
