import type { Client } from "discord.js";

import { AdventureApi } from "@/adventure/adventure-api.ts";
import type { AdventureTexts } from "@/adventure/context.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { messages } from "@/discord/messages.ts";
import { progressOf } from "@/domain/community/xp.ts";
import { logger } from "@/shared/logger.ts";

/** French wording of professions, items and quests: the bot's own messages, so the Activity says what the commands say. */
export const adventureTexts: AdventureTexts = {
  profession: (id) => messages.job.professions[id] ?? { name: id, tagline: "" },
  item: (id) => messages.job.items[id] ?? id,
  rarity: (rarity) => messages.job.rarities[rarity],
  quest: (id) => (messages.progress.questTexts as Readonly<Record<string, { name: string; description: string }>>)[id],
};

/** Adventure mode of the Activity: the account screens, served by the very services the slash commands use. */
export function composeAdventure(
  client: Client,
  services: Pick<
    HandlerContext,
    | "economyService"
    | "shopService"
    | "progressService"
    | "professionService"
    | "farmingService"
    | "fishingService"
    | "guildService"
    | "quoteService"
    | "communityService"
  >,
): AdventureApi {
  return new AdventureApi({
    economy: services.economyService,
    shop: services.shopService,
    progress: services.progressService,
    professions: services.professionService,
    farming: services.farmingService,
    fishing: services.fishingService,
    guilds: services.guildService,
    quotes: services.quoteService,
    texts: adventureTexts,
    memberContext: async (guildId, memberId) => {
      try {
        const guild = client.guilds.cache.get(guildId);
        const member = guild ? (guild.members.cache.get(memberId) ?? (await guild.members.fetch(memberId))) : null;

        return { roleIds: member ? [...member.roles.cache.keys()] : [], joinedAt: member?.joinedAt ?? null };
      } catch (error) {
        // Without the Discord member the shop's role and seniority requirements cannot be met: the safe answer.
        logger.warn("Adventure could not read the member", { error: error instanceof Error ? error.message : String(error) });

        return { roleIds: [], joinedAt: null };
      }
    },
    level: async (guildId, memberId) => {
      const { level, into, needed } = progressOf((await services.communityService.xp(guildId, memberId))?.xp ?? 0);

      return { level, into, needed };
    },
  });
}
