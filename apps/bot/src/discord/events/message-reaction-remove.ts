import { Events } from "discord.js";

import { syncStarboard } from "@/discord/engagement/starboard.ts";
import { handleRoleReaction } from "@/discord/tools/role-reactions.ts";
import { defineEvent } from "@/discord/events/types.ts";
import { logger } from "@/shared/logger.ts";

/** Réaction retirée : le compteur du starboard suit (il ne retire jamais un message déjà reposté). */
export const messageReactionRemove = defineEvent({
  name: Events.MessageReactionRemove,
  async execute(context, reaction, user) {
    if (user.bot || !reaction.message.guildId) {
      return;
    }

    await handleRoleReaction(context, reaction, user, "unreact").catch((error: unknown) =>
      logger.warn("Role reaction failed", { error: error instanceof Error ? error.message : String(error) }),
    );

    await syncStarboard(context, reaction).catch((error: unknown) =>
      logger.warn("Starboard failed", { error: error instanceof Error ? error.message : String(error) }),
    );
  },
});
