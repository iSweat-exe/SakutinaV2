import type { Client } from "discord.js";

import { announceSettled } from "@/discord/engagement/giveaway-flow.ts";
import type { EngagementService } from "@/domain/engagement/engagement-service.ts";
import { logger } from "@/shared/logger.ts";

/** Règle les giveaways dont l'échéance est passée. Un échec n'empêche pas les autres ; `settle` ne règle qu'une fois. */
export function createGiveawayRunner(
  client: Client,
  engagementService: Pick<EngagementService, "dueGiveaways" | "settle">,
): () => Promise<number> {
  return async () => {
    let settled = 0;

    for (const giveaway of await engagementService.dueGiveaways()) {
      try {
        const result = await engagementService.settle(giveaway.id);

        if (result) {
          settled += 1;
          await announceSettled(client, result);
        }
      } catch (error) {
        logger.error("Giveaway settlement failed", {
          giveawayId: giveaway.id,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    return settled;
  };
}
