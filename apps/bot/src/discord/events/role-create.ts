import { Events } from "discord.js";

import { logRoleCreate } from "@/discord/community/server-log.ts";
import { defineEvent } from "@/discord/events/types.ts";

/** Les permissions d'un rôle décident qui peut gérer le serveur : la liste est recalculée. */
export const roleCreate = defineEvent({
  name: Events.GuildRoleCreate,
  execute(context, role) {
    context.guildSync.schedule(role.guild);
    void logRoleCreate(context, role);
  },
});
