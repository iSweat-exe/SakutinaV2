import { Events } from "discord.js";

import { fireReaction } from "@/discord/automation/hooks.ts";
import { handleEventReaction } from "@/discord/community/random-events.ts";
import { handleRoleReaction } from "@/discord/tools/role-reactions.ts";
import { handleFishingReaction } from "@/discord/professions/fishing-flow.ts";
import { awardAutoXp } from "@/discord/progress/auto-xp.ts";
import { syncStarboard } from "@/discord/engagement/starboard.ts";
import { enforceSuggestionVote } from "@/discord/community/suggestion-votes.ts";
import { logger } from "@/shared/logger.ts";
import { defineEvent } from "@/discord/events/types.ts";

export const messageReactionAdd = defineEvent({
  name: Events.MessageReactionAdd,
  async execute(context, reaction, user) {
    const { activityTracker, communityService, phaethonTracker } = context;
    const guildId = reaction.message.guildId;

    if (user.bot || !guildId) {
      return;
    }

    await handleRoleReaction(context, reaction, user, "react").catch((error: unknown) =>
      logger.warn("Role reaction failed", { guildId, error: error instanceof Error ? error.message : String(error) }),
    );

    await handleEventReaction(context, reaction, user).catch((error: unknown) =>
      logger.warn("Random event reaction failed", { error: error instanceof Error ? error.message : String(error) }),
    );

    await handleFishingReaction(context, { messageId: reaction.message.id, emoji: reaction.emoji.name }, user.id).catch((error: unknown) =>
      logger.warn("Fishing reaction failed", { error: error instanceof Error ? error.message : String(error) }),
    );

    await syncStarboard(context, reaction).catch((error: unknown) =>
      logger.warn("Starboard failed", { error: error instanceof Error ? error.message : String(error) }),
    );

    await awardAutoXp(context, guildId, user.id, "reaction", reaction.message.channel);

    void fireReaction(context, reaction, user).catch((error: unknown) =>
      logger.warn("Automation trigger failed", { guildId, error: error instanceof Error ? error.message : String(error) }),
    );

    const at = new Date();
    activityTracker.recordReactionGiven(guildId, user.id, at);

    // L'auteur d'un message hors cache n'est connu qu'après récupération du message.
    const message = reaction.message.partial ? await reaction.message.fetch().catch(() => null) : reaction.message;
    const author = message?.author;

    // Suggestions : un vote par membre, pas pour la sienne.
    await enforceSuggestionVote(communityService, reaction.client.user?.id, message, reaction, user);

    if (author && !author.bot && author.id !== user.id) {
      activityTracker.recordReactionReceived(guildId, author.id, at);
      phaethonTracker.recordInteraction(guildId, user.id, author.id, at, { reactions: 1 });
    }
  },
});
