import type { CommunityContext } from "@/discord/handler-context.ts";
import { CommunityService } from "@/domain/community/community-service.ts";
import { EventBoard } from "@/domain/community/event-board.ts";
import { MessageCache } from "@/domain/community/message-cache.ts";
import { EngagementService } from "@/domain/engagement/engagement-service.ts";
import type { EconomyService } from "@/domain/economy/economy-service.ts";
import { logger } from "@/shared/logger.ts";
import type { Storage } from "../storage.ts";

/** Suggestions, vocaux temporaires, journal du serveur (mémoire seulement), événements aléatoires, sticky, anniversaires, starboard et giveaways. */
export function composeCommunity(storage: Storage, economyService: EconomyService): CommunityContext {
  return {
    communityService: new CommunityService(storage.communityStore),
    messageCache: new MessageCache(),
    engagementService: new EngagementService(storage.engagementStore, economyService),
    eventBoard: new EventBoard(undefined, undefined, storage.eventPostStore, (error) =>
      logger.warn("Could not store the event message", { error: error instanceof Error ? error.message : String(error) }),
    ),
  };
}
