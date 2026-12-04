import { Events } from "discord.js";

import { logEmojiDelete } from "@/discord/community/server-log.ts";
import { defineEvent } from "@/discord/events/types.ts";

/** Emoji supprimé : annoncé par le journal du serveur s'il est ouvert depuis le panneau. */
export const emojiDelete = defineEvent({
  name: Events.GuildEmojiDelete,
  execute(context, emoji) {
    void logEmojiDelete(context, emoji);
  },
});
