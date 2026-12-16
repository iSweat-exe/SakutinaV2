import { logger } from "@/shared/logger.ts";
import type { ErrorCode, LevelView, SlotSymbol, SlotsFeedEntry, SlotsSpin, SlotsView } from "@sakutina/activity-protocol";

type Reels = readonly [SlotSymbol, SlotSymbol, SlotSymbol];

/** The coins side of the slot machine: `/casino slots` itself in production, an in-memory fake in tests. */
export interface SlotsBank {
  limits(guildId: string): Promise<Readonly<{ enabled: boolean; min: number; max: number }>>;
  /** Stakes, draws and settles in one ledger write; `key` makes a retried spin a no-op. */
  spin(guildId: string, memberId: string, bet: number, key: string): Promise<Readonly<{ reels: Reels; payout: number; jackpot: number }>>;
  pot(guildId: string): Promise<number>;
  /** The pay table of the rules, so the interface never repeats it. */
  pays: SlotsView["pays"];
}

export type SlotsOptions = Readonly<{
  /** How long the reels turn on the player's screen: the room only hears about the spin after that. */
  revealMs: number;
  /** Minimum gap between two spins of one member, counted from the end of the previous one: only a guard against scripted spam. */
  lockMs: number;
  newId: () => string;
}>;

export class SlotsError extends Error {
  constructor(readonly code: ErrorCode) {
    super(code);
  }
}

/** What the slot machine needs from the room that hosts it. */
export interface SlotsHost {
  readonly guildId: string;
  nameOf(memberId: string): string;
  walletOf(memberId: string): number | null;
  /** Revision of the wallet last published for the member (grows with every accepted change). */
  walletRevOf(memberId: string): number;
  levelOf(memberId: string): LevelView | null;
  refreshWallet(memberId: string): Promise<void>;
  enqueue(task: () => Promise<void>): Promise<void>;
  broadcast(): void;
}

const FEED = 5;

/**
 * Slot machine of a voice channel. Everyone spins on their own with the exact rules, odds, limits and ledger of
 * `/casino slots` (the bank is the command's service): the room only adds the shared feed of wins.
 */
export class SlotsGame {
  active = false;
  private pot = 0;
  private seq = 0;
  private feedSeq = 0;
  private limits = { min: 10, max: 500 };
  private readonly spins = new Map<string, SlotsSpin>();
  private readonly busyUntil = new Map<string, number>();
  /** Members whose spin was received and is not finished: a second one cannot queue behind it. */
  private readonly inflight = new Set<string>();
  private feed: SlotsFeedEntry[] = [];

  constructor(
    private readonly host: SlotsHost,
    private readonly bank: SlotsBank,
    private readonly options: SlotsOptions,
  ) {}

  async enter(): Promise<void> {
    this.active = true;
    await this.refresh();
  }

  /**
   * Called synchronously when the intent is received, before it waits in the room's queue: a lever pulled again before
   * the previous spin settled is refused instead of becoming a second spin right behind the first.
   */
  claim(memberId: string): boolean {
    if (this.inflight.has(memberId)) return false;

    this.inflight.add(memberId);

    return true;
  }

  release(memberId: string): void {
    this.inflight.delete(memberId);
  }

  async spin(memberId: string, bet: number): Promise<void> {
    if ((this.busyUntil.get(memberId) ?? 0) > Date.now()) throw new SlotsError("wrong_phase");

    const result = await this.bank.spin(this.host.guildId, memberId, bet, `slt:${this.options.newId()}:${memberId}`);
    const spin: SlotsSpin = { id: ++this.seq, bet, reels: result.reels, payout: result.payout, jackpot: result.jackpot };

    this.spins.set(memberId, spin);
    // The wallet and the pot are independent reads: no reason to wait for one before asking the other.
    await Promise.all([this.host.refreshWallet(memberId), this.refresh()]);
    this.busyUntil.set(memberId, Date.now() + this.options.lockMs);

    if (spin.payout > 0 || spin.jackpot > 0) {
      const timer = setTimeout(() => {
        this.host
          .enqueue(async () => {
            this.feed = [
              {
                id: ++this.feedSeq,
                memberId,
                name: this.host.nameOf(memberId),
                reels: spin.reels,
                payout: spin.payout,
                jackpot: spin.jackpot,
              },
              ...this.feed,
            ].slice(0, FEED);
            this.host.broadcast();
          })
          .catch(() => undefined);
      }, this.options.revealMs);

      timer.unref?.();
    }
  }

  private async refresh(): Promise<void> {
    const [limits, pot] = await Promise.all([this.bank.limits(this.host.guildId), this.bank.pot(this.host.guildId)]).catch(
      (error: unknown) => {
        logger.error("Slots refresh failed", { guildId: this.host.guildId, error: error instanceof Error ? error.message : String(error) });

        return [undefined, undefined] as const;
      },
    );

    if (limits) this.limits = { min: limits.min, max: limits.max };
    if (pot !== undefined) this.pot = pot;
  }

  viewFor(memberId: string): SlotsView {
    return {
      you: memberId,
      balance: this.host.walletOf(memberId),
      balanceRev: this.host.walletRevOf(memberId),
      limits: this.limits,
      level: this.host.levelOf(memberId),
      pot: this.pot,
      spin: this.spins.get(memberId) ?? null,
      feed: this.feed,
      pays: this.bank.pays,
    };
  }

  /** Nobody is at the machine any more. A spin is staked and paid at once, so there is never anything to refund. */
  stop(): void {
    this.active = false;
  }
}
