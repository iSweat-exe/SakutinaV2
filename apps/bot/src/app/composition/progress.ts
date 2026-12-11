import type { EconomyContext, ProgressContext } from "@/discord/handler-context.ts";
import { ProgressService, type RewardPayer } from "@/domain/progress/progress-service.ts";
import { logger } from "@/shared/logger.ts";
import type { Storage } from "../storage.ts";

/** Progression : XP, niveaux et récompenses, payées par la réserve de l'économie. */
export function composeProgress(
  storage: Storage,
  { economyService, observeEconomy }: Pick<EconomyContext, "economyService" | "observeEconomy">,
): ProgressContext {
  const payer: RewardPayer = {
    reserve: async (guildId) => (await economyService.pools(guildId)).reserve,
    pay: (guildId, memberId, amount, key, reason) => economyService.payReward(guildId, memberId, amount, key, reason),
    mint: (guildId, bp) => economyService.mintCommunity(guildId, bp),
  };

  const progressService = new ProgressService(storage.progressStore, payer);

  observeEconomy((entry, account) => progressService.noteEntry(entry, account));
  void progressService
    .syncCatalog()
    .catch((error: unknown) =>
      logger.error("Progress catalog sync failed", { error: error instanceof Error ? error.message : String(error) }),
    );

  return { progressService };
}
