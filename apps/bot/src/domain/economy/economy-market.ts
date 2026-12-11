import type { TransactionResult } from "@/domain/economy/economy-store.ts";
import { EconomyError } from "@/domain/economy/economy-error.ts";
import {
  MARKET_FEE_PERCENT,
  NASDAQ_MAX_PAYOUT_PERCENT,
  NASDAQ_MAX_SHARES,
  purchaseCost,
  saleProceeds,
} from "@/domain/economy/economy-rules.ts";
import { sharePriceCents, type Pools } from "@/domain/economy/pools.ts";
import { EconomyCasino } from "@/domain/economy/economy-casino.ts";

/** Ce que coûte ou rapporte un ordre d'actions. */
export type ShareTrade = TransactionResult & Readonly<{ shares: number; value: number; fee: number; priceCents: number }>;

/** Cours de l'action Casino et ce qui le porte. */
export type Market = Readonly<{ priceCents: number; dayAgoCents: number | null; pools: Pools }>;

/** Actions Casino et action Nasdaq : le serveur est la contrepartie. */
export abstract class EconomyMarket extends EconomyCasino {
  /** Cours de l'action Casino, celui d'il y a 24 h (s'il existe) et les caisses. */
  async market(guildId: string): Promise<Market> {
    const pools = await this.store.pools(guildId, this.clock());
    const dayAgoCents = await this.store.priceBefore(guildId, new Date(this.clock().getTime() - 24 * 3_600_000));

    return { priceCents: sharePriceCents(pools.casino, pools.shares), dayAgoCents, pools };
  }

  /**
   * Achète `count` actions Casino au serveur, au cours (solde du casino par action, arrondi au profit du serveur),
   * plus 1 % de frais. L'argent va à la réserve ; le compte du casino, donc le cours, ne bouge pas.
   */
  async buyShares(guildId: string, memberId: string, count: number, idempotencyKey: string): Promise<ShareTrade> {
    assertShares(count);
    const now = this.clock();
    let trade = { value: 0, fee: 0, priceCents: 0 };

    const result = await this.transact(guildId, memberId, idempotencyKey, (account, pools) => {
      if (count > pools.float) {
        throw new EconomyError("shares_unavailable", { shares: pools.float });
      }

      const value = Math.ceil((count * pools.casino) / pools.shares);
      const fee = Math.ceil((value * MARKET_FEE_PERCENT) / 100);
      const cost = value + fee;

      if (value <= 0) {
        throw new EconomyError("casino_limit");
      }

      if (cost > account.wallet) {
        throw new EconomyError("insufficient_funds", { available: account.wallet });
      }

      trade = { value, fee, priceCents: sharePriceCents(pools.casino, pools.shares) };

      return this.mutation(
        account,
        "spend",
        cost,
        `market:buy:${count}`,
        idempotencyKey,
        now,
        {
          wallet: account.wallet - cost,
          shares: account.shares + count,
        },
        { moves: [{ pool: "reserve", amount: cost, reason: "market:buy" }], floatDelta: -count, volume: count },
      );
    });

    return { ...result, shares: count, ...trade };
  }

  /**
   * Vend `count` actions Casino au serveur, au cours (arrondi au profit du serveur), moins 1 % de frais. La réserve
   * paie ; si elle ne contient pas assez, `reserve_short` et rien ne change.
   */
  async sellShares(guildId: string, memberId: string, count: number, idempotencyKey: string): Promise<ShareTrade> {
    assertShares(count);
    const now = this.clock();
    let trade = { value: 0, fee: 0, priceCents: 0 };

    const result = await this.transact(guildId, memberId, idempotencyKey, (account, pools) => {
      if (count > account.shares) {
        throw new EconomyError("shares_unavailable", { shares: account.shares });
      }

      const value = Math.floor((count * pools.casino) / pools.shares);
      const fee = Math.floor((value * MARKET_FEE_PERCENT) / 100);
      const proceeds = value - fee;

      if (proceeds <= 0) {
        throw new EconomyError("casino_limit");
      }

      if (proceeds > pools.reserve) {
        throw new EconomyError("reserve_short", { available: pools.reserve });
      }

      trade = { value, fee, priceCents: sharePriceCents(pools.casino, pools.shares) };

      return this.mutation(
        account,
        "earn",
        proceeds,
        `market:sell:${count}`,
        idempotencyKey,
        now,
        {
          wallet: account.wallet + proceeds,
          shares: account.shares - count,
        },
        { moves: [{ pool: "reserve", amount: -proceeds, reason: "market:sell" }], floatDelta: count, volume: count },
      );
    });

    return { ...result, shares: count, ...trade };
  }

  /**
   * Achète `count` actions Nasdaq au serveur au cours réel `priceCents` (en centièmes de pièce), arrondi au profit du
   * serveur, plus 1 % de frais. L'argent va à la réserve. Un membre ne détient jamais plus de `NASDAQ_MAX_SHARES` actions :
   * c'est ce qui borne ce que la réserve peut devoir si le cours monte.
   */
  async buyNasdaq(guildId: string, memberId: string, count: number, idempotencyKey: string, priceCents: number): Promise<ShareTrade> {
    assertShares(count);
    assertPrice(priceCents);
    const now = this.clock();
    let trade = { value: 0, fee: 0, priceCents };

    const result = await this.transact(guildId, memberId, idempotencyKey, (account) => {
      if (account.nasdaqShares + count > NASDAQ_MAX_SHARES) {
        throw new EconomyError("holding_limit", { max: Math.max(NASDAQ_MAX_SHARES - account.nasdaqShares, 0) });
      }

      const { value, fee, cost } = purchaseCost(count, priceCents);

      if (cost > account.wallet) {
        throw new EconomyError("insufficient_funds", { available: account.wallet });
      }

      trade = { value, fee, priceCents };

      return this.mutation(
        account,
        "spend",
        cost,
        `market:nasdaq:buy:${count}`,
        idempotencyKey,
        now,
        {
          wallet: account.wallet - cost,
          nasdaqShares: account.nasdaqShares + count,
        },
        { moves: [{ pool: "reserve", amount: cost, reason: "market:nasdaq:buy" }] },
      );
    });

    return { ...result, shares: count, ...trade };
  }

  /**
   * Vend `count` actions Nasdaq au serveur au cours réel, arrondi au profit du serveur, moins 1 % de frais. La réserve
   * paie, jamais plus que `NASDAQ_MAX_PAYOUT_PERCENT` % de son solde en une vente : au-delà, `reserve_short` et rien ne
   * change (on peut vendre moins, ou plus tard).
   */
  async sellNasdaq(guildId: string, memberId: string, count: number, idempotencyKey: string, priceCents: number): Promise<ShareTrade> {
    assertShares(count);
    assertPrice(priceCents);
    const now = this.clock();
    let trade = { value: 0, fee: 0, priceCents };

    const result = await this.transact(guildId, memberId, idempotencyKey, (account, pools) => {
      if (count > account.nasdaqShares) {
        throw new EconomyError("shares_unavailable", { shares: account.nasdaqShares });
      }

      const { value, fee, proceeds } = saleProceeds(count, priceCents);
      const payable = Math.floor((pools.reserve * NASDAQ_MAX_PAYOUT_PERCENT) / 100);

      if (proceeds <= 0) {
        throw new EconomyError("invalid_amount");
      }

      if (proceeds > payable) {
        throw new EconomyError("reserve_short", { available: payable });
      }

      trade = { value, fee, priceCents };

      return this.mutation(
        account,
        "earn",
        proceeds,
        `market:nasdaq:sell:${count}`,
        idempotencyKey,
        now,
        {
          wallet: account.wallet + proceeds,
          nasdaqShares: account.nasdaqShares - count,
        },
        { moves: [{ pool: "reserve", amount: -proceeds, reason: "market:nasdaq:sell" }] },
      );
    });

    return { ...result, shares: count, ...trade };
  }

  /** Efface les bougies de 15 min de plus de 30 jours (le graphique d'une heure en montre 80, soit 3 jours et demi). */
  purgeCandles(now: Date = this.clock()): Promise<number> {
    return this.store.purgeCandles(new Date(now.getTime() - 30 * 24 * 3_600_000));
  }
}

export function assertShares(count: number): void {
  if (!Number.isSafeInteger(count) || count <= 0) {
    throw new EconomyError("invalid_amount");
  }
}

export function assertPrice(priceCents: number): void {
  if (!Number.isSafeInteger(priceCents) || priceCents <= 0) {
    throw new EconomyError("invalid_amount");
  }
}
