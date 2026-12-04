import { Events } from "discord.js";

import { logEmojiUpdate } from "@/discord/community/server-log.ts";
import { defineEvent } from "@/discord/events/types.ts";

/** Emoji modifié : annoncé par le journal du serveur s'il est ouvert depuis le panneau. */
export const emojiUpdate = defineEvent({
  name: Events.GuildEmojiUpdate,
  execute(context, oldEmoji, emoji) {
    void logEmojiUpdate(context, oldEmoji, emoji);
  },
});
