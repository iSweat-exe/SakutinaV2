import type { Message, SendableChannels } from "discord.js";

import type { HandlerContext } from "@/discord/handler-context.ts";
import { messages } from "@/discord/messages.ts";
import { createPanel } from "@/discord/ui/panels.ts";
import { post } from "@/discord/ui/replies.ts";
import type { Sticky } from "@/domain/engagement/engagement-types.ts";
import { logger } from "@/shared/logger.ts";

type Services = Pick<HandlerContext, "engagementService">;

/** Remet le message épinglé en bas du salon : supprime l'ancien exemplaire (s'il existe encore), publie le nouveau. */
export async function postSticky({ engagementService }: Services, channel: SendableChannels, sticky: Sticky): Promise<void> {
  if (sticky.lastMessageId && "messages" in channel) {
    await channel.messages.delete(sticky.lastMessageId).catch(() => undefined);
  }

  const posted = await post(
    channel,
    createPanel({ category: "community", description: sticky.content, footer: messages.engagement.sticky.footer }),
  );

  await engagementService.recordStickyPost(sticky.guildId, sticky.channelId, posted.id);
}

/**
 * Un message vient d'être écrit dans un salon : s'il a un sticky, il est remis en bas. Au plus une fois toutes les 5 secondes
 * par salon ; un message de sticky lui-même (écrit par le bot) ne déclenche rien, c'est déjà exclu en amont.
 */
export async function bumpSticky(context: Services, message: Message<true>): Promise<void> {
  const sticky = await context.engagementService.stickyFor(message.guildId, message.channelId);

  if (!sticky || !context.engagementService.claimRepost(message.channelId) || !message.channel.isSendable()) {
    return;
  }

  try {
    await postSticky(context, message.channel, sticky);
  } catch (error) {
    logger.warn("Sticky repost failed", {
      guildId: message.guildId,
      channelId: message.channelId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
