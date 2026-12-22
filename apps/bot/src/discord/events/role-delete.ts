import { Events } from "discord.js";

import { logRoleDelete } from "@/discord/community/server-log.ts";
import { defineEvent } from "@/discord/events/types.ts";
import { logger } from "@/shared/logger.ts";

/** Les permissions d'un rôle décident qui peut gérer le serveur : la liste est recalculée. */
export const roleDelete = defineEvent({
  name: Events.GuildRoleDelete,
  execute(context, role) {
    context.guildSync.schedule(role.guild);
    void context.roleGrantService.roleDeleted(role.guild.id, role.id).catch((error: unknown) => {
      logger.warn("Failed to drop the temporary roles of a deleted role", {
        guildId: role.guild.id,
        error: error instanceof Error ? error.message : String(error),
      });
    });
    void logRoleDelete(context, role);
  },
});
