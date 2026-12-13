import type { TransactionResult } from "@/domain/economy/economy-store.ts";
import { EconomyError } from "@/domain/economy/economy-error.ts";
import {
  CASINO_DAILY_LOSS_PERCENT,
  CASINO_MAX_BET_PERCENT,
  CASINO_WORST_CASE_PERCENT,
  JACKPOT_SHARE_PERCENT,
} from "@/domain/economy/economy-rules.ts";
import { casinoBetLimit, casinoClosedToday, type PoolMove, type Pools } from "@/domain/economy/pools.ts";
import { type Account, type LedgerEntry } from "@/domain/economy/economy-types.ts";
import { EconomyCore, assertAmount } from "@/domain/economy/economy-core.ts";

/** Une partie de casino réglée : le compte après, l'écriture (aucune à égalité) et le jackpot gagné. */
export type CasinoSettled = Readonly<{ account: Account; entry: LedgerEntry | null; replayed: boolean; jackpot: number }>;

/** Parties de casino : mise, règlement, remboursement. */
export abstract class EconomyCasino extends EconomyCore {
  /** Mise maximale que le casino accepte maintenant pour un jeu dont le pire gain net vaut `maxNet` fois la mise. */
  async casinoBetCeiling(guildId: string, maxNet: number): Promise<Readonly<{ max: number; closedToday: boolean }>> {
    const pools = await this.store.pools(guildId, this.clock());

    return { max: betLimitOf(pools, maxNet), closedToday: casinoClosedToday(pools, CASINO_DAILY_LOSS_PERCENT) };
  }

  /**
   * Règle d'un coup un jeu à issue immédiate : le joueur met `bet`, récupère `payout` (mise comprise), et la
   * cagnotte entière s'il a touché le jackpot. Une seule écriture, atomique. Le casino paie le gain net ; une perte va
   * au casino, sauf 5 % pour la cagnotte. Avant tout, la mise est confrontée au casino (pire gain `maxNet`, perte
   * maximale du jour) : ce contrôle ne dépend pas du tirage. Raison suffixée `:win`, `:loss` ou `:jackpot`.
   */
  async settle(
    guildId: string,
    memberId: string,
    bet: number,
    payout: number,
    reason: string,
    idempotencyKey: string,
    options: Readonly<{ maxNet: number; jackpot?: boolean }>,
  ): Promise<CasinoSettled> {
    assertAmount(bet);

    if (!Number.isSafeInteger(payout) || payout < 0) {
      throw new EconomyError("invalid_amount");
    }

    const now = this.clock();
    let jackpot = 0;

    if (payout === bet && !options.jackpot) {
      // Égalité sans jackpot : rien ne bouge, rien n'est écrit (mais la mise devait être couverte).
      const [account, pools] = await Promise.all([this.getAccount(guildId, memberId), this.store.pools(guildId, this.clock())]);

      if (bet > account.wallet) {
        throw new EconomyError("insufficient_funds", { available: account.wallet });
      }

      assertCasinoCovers(pools, bet, options.maxNet);

      return { account, entry: null, replayed: false, jackpot: 0 };
    }

    const result = await this.transact(guildId, memberId, idempotencyKey, (account, pools) => {
      if (bet > account.wallet) {
        throw new EconomyError("insufficient_funds", { available: account.wallet });
      }

      assertCasinoCovers(pools, bet, options.maxNet);
      jackpot = options.jackpot ? pools.jackpot : 0;
      const net = payout - bet;
      const gain = net + jackpot;
      const why = `${reason}:${jackpot > 0 ? "jackpot" : gain > 0 ? "win" : "loss"}`;
      const moves: PoolMove[] = [];

      if (net > 0) {
        moves.push({ pool: "casino", amount: -net, reason: why });
      } else if (net < 0) {
        const toJackpot = Math.floor((-net * JACKPOT_SHARE_PERCENT) / 100);
        moves.push({ pool: "casino", amount: -net - toJackpot, reason: why });

        if (toJackpot > 0) {
          moves.push({ pool: "jackpot", amount: toJackpot, reason: why });
        }
      }

      if (jackpot > 0) {
        moves.push({ pool: "jackpot", amount: -jackpot, reason: why });
      }

      return this.mutation(
        account,
        gain > 0 ? "earn" : "spend",
        Math.abs(gain),
        why,
        idempotencyKey,
        now,
        {
          wallet: account.wallet + gain,
        },
        { moves },
      );
    });

    return { account: result.account, entry: result.entry, replayed: result.replayed, jackpot };
  }

  /**
   * Met une mise en jeu (blackjack : la mise, puis le « double ») : elle quitte le portefeuille pour le compte du
   * casino. Contrôlée contre le casino comme `settle` (pire gain `maxNet` fois la mise) ; `null` = déjà couverte.
   */
  async casinoStake(
    guildId: string,
    memberId: string,
    amount: number,
    reason: string,
    idempotencyKey: string,
    maxNet: number | null,
  ): Promise<TransactionResult> {
    assertAmount(amount);
    const now = this.clock();

    return this.transact(guildId, memberId, idempotencyKey, (account, pools) => {
      if (amount > account.wallet) {
        throw new EconomyError("insufficient_funds", { available: account.wallet });
      }

      if (maxNet !== null) {
        assertCasinoCovers(pools, amount, maxNet);
      }

      return this.mutation(
        account,
        "spend",
        amount,
        reason,
        idempotencyKey,
        now,
        { wallet: account.wallet - amount },
        {
          moves: [{ pool: "casino", amount, reason }],
        },
      );
    });
  }

  /** Dépense sans contrepartie de jeu (cosmétique de l'Activity) : les pièces retournent à la réserve du serveur. */
  async spendToReserve(
    guildId: string,
    memberId: string,
    amount: number,
    reason: string,
    idempotencyKey: string,
  ): Promise<TransactionResult> {
    assertAmount(amount);
    const now = this.clock();

    return this.transact(guildId, memberId, idempotencyKey, (account) => {
      if (amount > account.wallet) {
        throw new EconomyError("insufficient_funds", { available: account.wallet });
      }

      return this.mutation(
        account,
        "spend",
        amount,
        reason,
        idempotencyKey,
        now,
        { wallet: account.wallet - amount },
        {
          moves: [{ pool: "reserve", amount, reason }],
        },
      );
    });
  }

  /**
   * Fin d'une main en plusieurs temps (blackjack) : `payout` (mise comprise) revient au joueur depuis le casino, puis
   * la réserve s'il le fallait, jamais au-delà de ce qu'elles contiennent. Une main perdue n'écrit rien : la mise est
   * déjà au casino.
   */
  async casinoReturn(
    guildId: string,
    memberId: string,
    payout: number,
    reason: string,
    idempotencyKey: string,
  ): Promise<TransactionResult> {
    assertAmount(payout);
    const now = this.clock();

    return this.transact(guildId, memberId, idempotencyKey, (account, pools) => {
      const fromCasino = Math.min(payout, pools.casino);
      const fromReserve = Math.min(payout - fromCasino, pools.reserve);
      const paid = fromCasino + fromReserve;
      const moves: PoolMove[] = [{ pool: "casino", amount: -fromCasino, reason }];

      if (fromReserve > 0) {
        moves.push({ pool: "reserve", amount: -fromReserve, reason });
      }

      if (paid <= 0) {
        throw new EconomyError("casino_limit");
      }

      return this.mutation(account, "earn", paid, reason, idempotencyKey, now, { wallet: account.wallet + paid }, { moves });
    });
  }
}

/** Mise maximale que le casino couvre pour un jeu dont le pire gain net vaut `maxNet` fois la mise. */
export function betLimitOf(pools: Pools, maxNet: number): number {
  return casinoBetLimit(pools.casino, maxNet, CASINO_MAX_BET_PERCENT, CASINO_WORST_CASE_PERCENT);
}

export function assertCasinoCovers(pools: Pools, bet: number, maxNet: number): void {
  if (casinoClosedToday(pools, CASINO_DAILY_LOSS_PERCENT) || bet > betLimitOf(pools, maxNet)) {
    throw new EconomyError("casino_limit", { max: betLimitOf(pools, maxNet) });
  }
}
