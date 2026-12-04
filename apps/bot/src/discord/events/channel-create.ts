import { Events } from "discord.js";

import { logChannelCreate } from "@/discord/community/server-log.ts";
import { defineEvent } from "@/discord/events/types.ts";

/** Un nouveau salon peut recevoir les alertes : la liste proposée dans le panneau est recalculée. */
export const channelCreate = defineEvent({
  name: Events.ChannelCreate,
  execute(context, channel) {
    context.guildSync.schedule(channel.guild);
    void logChannelCreate(context, channel);
  },
});
