import { Events } from "discord.js";

import { logEdit } from "@/discord/community/message-log.ts";
import { defineEvent } from "@/discord/events/types.ts";

/** Message modifié : journalisé (avant et après) si le serveur a ouvert le journal de messages depuis le panneau. */
export const messageUpdate = defineEvent({
  name: Events.MessageUpdate,
  async execute(context, oldMessage, newMessage) {
    await logEdit(context, oldMessage, newMessage);
  },
});
