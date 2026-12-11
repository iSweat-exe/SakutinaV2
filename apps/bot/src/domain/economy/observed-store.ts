import type { Account, LedgerEntry } from "@/domain/economy/economy-types.ts";
import type {
  EconomyStore,
  InterestRun,
  LooseResult,
  TransactOptions,
  TransactionResult,
  TransferResult,
} from "@/domain/economy/economy-store.ts";
import type { InterestCandidate, InterestPlan } from "@/domain/economy/interest.ts";
import type { Mutation } from "@/domain/economy/economy-store.ts";
import type { Pools } from "@/domain/economy/pools.ts";
import type { WeeklyInput, WeeklyPlan } from "@/domain/economy/weekly.ts";

export type EntryListener = (entry: LedgerEntry, account: Account) => void;

/**
 * Le stockage de l'économie, avec des écouteurs qui voient chaque écriture du grand livre réussie (jamais un rejeu).
 * C'est ainsi que la progression compte travaux, paiements et parties sans que l'économie la connaisse. Une erreur d'un
 * écouteur n'affecte jamais l'opération.
 */
export class ObservedEconomyStore implements EconomyStore {
  private readonly listeners: EntryListener[] = [];

  constructor(private readonly inner: EconomyStore) {}

  listen(listener: EntryListener): void {
    this.listeners.push(listener);
  }

  private emit(result: TransactionResult | LooseResult): void {
    if (result.replayed || !result.entry) {
      return;
    }

    for (const listener of this.listeners) {
      try {
        listener(result.entry, result.account);
      } catch {
        // Un écouteur ne doit jamais faire échouer une écriture déjà faite.
      }
    }
  }

  find(guildId: string, memberId: string): Promise<Account | null> {
    return this.inner.find(guildId, memberId);
  }

  async transact(
    guildId: string,
    memberId: string,
    key: string,
    mutate: (account: Account, pools: Pools) => Mutation,
    options?: TransactOptions,
  ): Promise<TransactionResult> {
    const result = await this.inner.transact(guildId, memberId, key, mutate, options);
    this.emit(result);

    return result;
  }

  async transfer(
    guildId: string,
    fromId: string,
    toId: string,
    fromKey: string,
    toKey: string,
    mutateFrom: (account: Account, pools: Pools) => Mutation,
    mutateTo: (account: Account, pools: Pools) => Mutation,
  ): Promise<TransferResult> {
    const result = await this.inner.transfer(guildId, fromId, toId, fromKey, toKey, mutateFrom, mutateTo);
    this.emit(result.from);
    this.emit(result.to);

    return result;
  }

  accrueInterest(
    guildId: string,
    day: string,
    since: Date,
    now: Date,
    plan: (candidates: readonly InterestCandidate[], reserve: number) => InterestPlan,
  ): Promise<InterestRun | null> {
    return this.inner.accrueInterest(guildId, day, since, now, plan);
  }

  weekly(guildId: string, week: string, now: Date, plan: (input: WeeklyInput) => WeeklyPlan): Promise<WeeklyPlan | null> {
    return this.inner.weekly(guildId, week, now, plan);
  }

  mintArrival(guildId: string, memberId: string, amount: number, at: Date): Promise<boolean> {
    return this.inner.mintArrival(guildId, memberId, amount, at);
  }

  mintCommunity(guildId: string, bp: number, at: Date): Promise<number> {
    return this.inner.mintCommunity(guildId, bp, at);
  }

  forget(guildId: string, memberId: string, at: Date): Promise<Readonly<{ returned: number; shares: number }>> {
    return this.inner.forget(guildId, memberId, at);
  }

  pools(guildId: string, at?: Date): Promise<Pools> {
    return this.inner.pools(guildId, at);
  }

  priceBefore(guildId: string, at: Date): Promise<number | null> {
    return this.inner.priceBefore(guildId, at);
  }

  purgeCandles(before: Date): Promise<number> {
    return this.inner.purgeCandles(before);
  }

  leaderboard(guildId: string, limit: number): Promise<readonly Account[]> {
    return this.inner.leaderboard(guildId, limit);
  }

  history(guildId: string, memberId: string, limit: number, offset?: number): Promise<readonly LedgerEntry[]> {
    return this.inner.history(guildId, memberId, limit, offset);
  }
}
