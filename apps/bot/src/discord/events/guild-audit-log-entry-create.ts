import { Events } from "discord.js";

import { defineEvent } from "@/discord/events/types.ts";

/** Anti-nuke : le journal d'audit est la seule source qui nomme l'auteur d'une suppression ou d'un bannissement. */
export const guildAuditLogEntryCreate = defineEvent({
  name: Events.GuildAuditLogEntryCreate,
  async execute(context, entry, guild) {
    await context.antiNuke.onAuditEntry(guild, entry);
  },
});
