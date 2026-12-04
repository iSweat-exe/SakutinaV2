import { Events } from "discord.js";

import { logDelete } from "@/discord/community/message-log.ts";
import { defineEvent } from "@/discord/events/types.ts";

/** Message supprimé : journalisé (contenu et auteur) si le serveur a ouvert le journal de messages depuis le panneau. */
export const messageDelete = defineEvent({
  name: Events.MessageDelete,
  async execute(context, message) {
    await logDelete(context, message);
  },
});
