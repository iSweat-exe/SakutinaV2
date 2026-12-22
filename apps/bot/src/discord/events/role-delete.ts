import { Events } from "discord.js";

import { logRoleDelete } from "@/discord/community/server-log.ts";
import { defineEvent } from "@/discord/events/types.ts";

/** Les permissions d'un rôle décident qui peut gérer le serveur : la liste est recalculée. */
export const roleDelete = defineEvent({
  name: Events.GuildRoleDelete,
  execute(context, role) {
    context.guildSync.schedule(role.guild);
    // Temporary roles are not dropped here: an anti-nuke restore recreates the role and remaps them. Expiry closes the rest.
    void logRoleDelete(context, role);
  },
});
