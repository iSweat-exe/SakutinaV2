import type { EconomyContext, ProgressContext } from "@/discord/handler-context.ts";
import { ProgressService, type RewardPayer } from "@/domain/progress/progress-service.ts";
import type { Storage } from "../storage.ts";

/** Progression : XP, niveaux et récompenses, payées par la réserve de l'économie. */
export function composeProgress(storage: Storage, { economyService }: Pick<EconomyContext, "economyService">): ProgressContext {
  const payer: RewardPayer = {
    reserve: async (guildId) => (await economyService.pools(guildId)).reserve,
    pay: (guildId, memberId, amount, key, reason) => economyService.payReward(guildId, memberId, amount, key, reason),
  };

  return { progressService: new ProgressService(storage.progressStore, payer) };
}
