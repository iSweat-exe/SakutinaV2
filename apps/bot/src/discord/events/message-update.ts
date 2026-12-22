import { Events, type Message, type PartialMessage } from "discord.js";

import { enforceAutomod } from "@/discord/automod/enforce.ts";
import { logEdit } from "@/discord/community/message-log.ts";
import { defineEvent } from "@/discord/events/types.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { logger } from "@/shared/logger.ts";

const RECENT_EDIT_MS = 60_000;

/** Passe un message modifié par l'auto-modération, sinon il suffirait de poster puis de modifier pour la contourner. */
async function moderateEdit(context: HandlerContext, oldMessage: Message | PartialMessage, newMessage: Message | PartialMessage) {
  if (!newMessage.guildId) {
    return;
  }

  const current = newMessage.partial ? await newMessage.fetch().catch(() => null) : newMessage;

  if (!current || current.author.bot || !current.inGuild()) {
    return;
  }

  // A link preview added by Discord also fires this event: the text has not changed.
  // Without the old text, only a recent edit counts: pinning an old edited message fires this event too.
  const unchanged = oldMessage.partial
    ? current.editedTimestamp === null || Date.now() - current.editedTimestamp > RECENT_EDIT_MS
    : oldMessage.content === current.content;

  if (!unchanged) {
    await enforceAutomod(context, current, { edited: true });
  }
}

/** Message modifié : journalisé (avant et après) si le serveur a ouvert le journal de messages, puis modéré. */
export const messageUpdate = defineEvent({
  name: Events.MessageUpdate,
  async execute(context, oldMessage, newMessage) {
    // The log first: it must hold the edited text before automod deletes the message.
    await logEdit(context, oldMessage, newMessage).catch((error: unknown) => {
      logger.warn("Message edit log failed", { error: error instanceof Error ? error.message : String(error) });
    });
    await moderateEdit(context, oldMessage, newMessage);
  },
});
