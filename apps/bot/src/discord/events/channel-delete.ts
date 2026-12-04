import { Events } from "discord.js";

import { defineEvent } from "@/discord/events/types.ts";
import { logger } from "@/shared/logger.ts";

/** Salon supprimé : il disparaît de la liste proposée dans le panneau, et d'un éventuel vocal temporaire suivi. */
export const channelDelete = defineEvent({
  name: Events.ChannelDelete,
  async execute({ guildSync, communityService }, channel) {
    if (channel.isDMBased()) {
      return;
    }

    guildSync.schedule(channel.guild);

    if (channel.isVoiceBased()) {
      await communityService
        .releaseTempVoice(channel.id)
        .catch((error: unknown) => logger.warn("Could not forget a deleted voice channel", { error: error instanceof Error ? error.message : String(error) }));
    }
  },
});
