import { MAX_BALANCE } from "@/domain/economy/economy-rules.ts";
import { EconomyError } from "@/domain/economy/economy-error.ts";
import type { Mutation } from "@/domain/economy/economy-store.ts";
import type { Account, LedgerKind } from "@/domain/economy/economy-types.ts";
import type { PoolChange } from "@/domain/economy/pools.ts";

export type AccountChanges = Partial<
  Pick<Account, "wallet" | "bank" | "lastWorkAt" | "lastDailyAt" | "dailyStreak" | "shares" | "nasdaqShares">
>;

/**
 * Une écriture économique : le compte après `changes`, l'entrée de grand livre correspondante et, au besoin, ce que
 * l'opération fait aux caisses du serveur. Refuse un solde au-delà du plafond. Commun au service économique et à la
 * boutique, pour qu'aucune opération ne contourne les règles du grand livre.
 */
export function ledgerMutation(
  account: Account,
  kind: LedgerKind,
  amount: number,
  reason: string,
  idempotencyKey: string,
  now: Date,
  changes: AccountChanges,
  pools?: PoolChange,
): Mutation {
  const next: Account = { ...account, ...changes };

  if (next.wallet > MAX_BALANCE || next.bank > MAX_BALANCE) {
    throw new EconomyError("balance_limit");
  }

  return {
    account: next,
    entry: {
      id: crypto.randomUUID(),
      guildId: account.guildId,
      memberId: account.memberId,
      kind,
      amount,
      walletAfter: next.wallet,
      bankAfter: next.bank,
      reason,
      idempotencyKey,
      createdAt: now,
    },
    ...(pools ? { pools } : {}),
  };
}
