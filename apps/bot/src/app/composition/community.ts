import type { CommunityContext } from "@/discord/handler-context.ts";
import { CommunityService } from "@/domain/community/community-service.ts";
import { EventBoard } from "@/domain/community/event-board.ts";
import { MessageCache } from "@/domain/community/message-cache.ts";
import type { Storage } from "../storage.ts";

/** Suggestions, vocaux temporaires, journal du serveur (mémoire seulement) et événements aléatoires. */
export function composeCommunity(storage: Storage): CommunityContext {
  return {
    communityService: new CommunityService(storage.communityStore),
    messageCache: new MessageCache(),
    eventBoard: new EventBoard(),
  };
}
