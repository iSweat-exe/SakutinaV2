import { Events } from "discord.js";

import { logBulkDelete } from "@/discord/community/message-log.ts";
import { defineEvent } from "@/discord/events/types.ts";

/** Suppression groupée (purge) : un seul message dans le journal de messages, avec le nombre et un extrait. */
export const messageDeleteBulk = defineEvent({
  name: Events.MessageBulkDelete,
  async execute(context, deleted) {
    await logBulkDelete(context, deleted);
  },
});
