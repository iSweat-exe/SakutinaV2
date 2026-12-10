import type { EconomyStore, Mutation, TransactOptions, TransactionResult } from "@/domain/economy/economy-store.ts";
import { EconomyError } from "@/domain/economy/economy-error.ts";
import { noEffects, type EconomyEffects } from "@/domain/economy/economy-effects.ts";
import { MAX_BALANCE } from "@/domain/economy/economy-rules.ts";
import { ledgerMutation, type AccountChanges } from "@/domain/economy/ledger.ts";
import { applyMoves, type PoolChange, type PoolMove, type Pools } from "@/domain/economy/pools.ts";
import { emptyAccount, type Account, type LedgerEntry, type LedgerKind } from "@/domain/economy/economy-types.ts";

export type Clock = () => Date;
export type Random = () => number;

/**
 * Règles de l'économie en circuit fermé. Aucune dépendance à Discord : une opération économique ne peut pas
 * déclencher d'action de modération. Aucune pièce n'est créée ici : tout gain sort d'une caisse du serveur (réserve,
 * casino, jackpot) ou d'un autre compte, dans la limite de ce qu'elle contient.
 */
export abstract class EconomyCore {
  constructor(
    protected readonly store: EconomyStore,
    protected readonly clock: Clock = () => new Date(),
    protected readonly random: Random = Math.random,
    /** Boosts et protections accordés par la boutique ; sans elle, aucun. */
    protected readonly effects: EconomyEffects = noEffects,
  ) {}


  async getAccount(guildId: string, memberId: string): Promise<Account> {
    return (await this.store.find(guildId, memberId)) ?? emptyAccount(guildId, memberId);
  }


  history(guildId: string, memberId: string, limit = 10, offset = 0): Promise<readonly LedgerEntry[]> {
    return this.store.history(guildId, memberId, limit, offset);
  }


  /** Caisses du serveur : réserve, casino, jackpot, actions. */
  pools(guildId: string): Promise<Pools> {
    return this.store.pools(guildId, this.clock());
  }


  /** Comptes les plus riches du serveur. */
  leaderboard(guildId: string, limit = 10): Promise<readonly Account[]> {
    return this.store.leaderboard(guildId, limit);
  }


  /** `/me forget` : le solde retourne à la réserve, les actions au serveur, puis compte et grand livre sont effacés. */
  forget(guildId: string, memberId: string): Promise<Readonly<{ returned: number; shares: number }>> {
    return this.store.forget(guildId, memberId, this.clock());
  }


  /** `store.transact` à l'heure de l'horloge du service. */
  protected transact(
    guildId: string,
    memberId: string,
    idempotencyKey: string,
    mutate: (account: Account, pools: Pools) => Mutation,
    options: TransactOptions = {},
  ): Promise<TransactionResult> {
    return this.store.transact(guildId, memberId, idempotencyKey, mutate, { at: this.clock(), ...options });
  }


  protected mutation(
    account: Account,
    kind: LedgerKind,
    amount: number,
    reason: string,
    idempotencyKey: string,
    now: Date,
    changes: AccountChanges,
    pools?: PoolChange,
  ) {
    return ledgerMutation(account, kind, amount, reason, idempotencyKey, now, changes, pools);
  }
}


export function assertAmount(amount: number): void {
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > MAX_BALANCE) {
    throw new EconomyError("invalid_amount");
  }
}


/** Contrôle de cohérence réutilisé par les stockages : les caisses après ces déplacements, ou une erreur. */
export function poolsAfter(pools: Pools, moves: readonly PoolMove[]): Readonly<Record<"reserve" | "casino" | "jackpot", number>> {
  const next = applyMoves(pools, moves);

  if (!next) {
    throw new EconomyError("casino_limit");
  }

  return next;
}
