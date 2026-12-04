import { Events } from "discord.js";

import { logChannelUpdate } from "@/discord/community/server-log.ts";
import { defineEvent } from "@/discord/events/types.ts";

/** Salon renommé, déplacé ou dont les permissions changent : la liste proposée dans le panneau est recalculée. */
export const channelUpdate = defineEvent({
  name: Events.ChannelUpdate,
  execute(context, oldChannel, channel) {
    if (!channel.isDMBased()) {
      context.guildSync.schedule(channel.guild);

      if (!oldChannel.isDMBased()) {
        void logChannelUpdate(context, oldChannel, channel);
      }
    }
  },
});
