import { Events } from "discord.js";

import { logEmojiCreate } from "@/discord/community/server-log.ts";
import { defineEvent } from "@/discord/events/types.ts";

/** Emoji ajouté : annoncé par le journal du serveur s'il est ouvert depuis le panneau. */
export const emojiCreate = defineEvent({
  name: Events.GuildEmojiCreate,
  execute(context, emoji) {
    void logEmojiCreate(context, emoji);
  },
});
