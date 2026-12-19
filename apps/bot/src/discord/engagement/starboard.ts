import {
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  type Guild,
  type Message,
  type MessageReaction,
  type PartialMessage,
  type PartialMessageReaction,
  type SendableChannels,
} from "discord.js";

import type { HandlerContext } from "@/discord/handler-context.ts";
import { messages } from "@/discord/messages.ts";
import { buttonRow } from "@/discord/ui/controls.ts";
import { createPanel, type Panel } from "@/discord/ui/panels.ts";
import { parseStarboardEmoji } from "@/domain/engagement/engagement-rules.ts";
import { logger } from "@/shared/logger.ts";

type Services = Pick<HandlerContext, "engagementService">;

const text = messages.engagement.starboard;
/** Au plus ce nombre de réactions est relu pour compter ; au-delà, le total annoncé par Discord fait foi. */
const MAX_REACTORS_READ = 100;
/** Messages en cours de traitement : deux réactions simultanées ne publient pas deux fois le même message. */
const inFlight = new Set<string>();

function starboardPanel(message: Message, stars: number, emoji: string): Panel {
  const attachment = message.attachments.find((file) => file.contentType?.startsWith("image/"));
  const body = message.content.length > 1_800 ? `${message.content.slice(0, 1_800)}…` : message.content;

  return createPanel({
    category: "community",
    author: { name: message.member?.displayName ?? message.author.username },
    description: body.length > 0 ? body : undefined,
    fields: [
      { name: text.reactions, value: text.count(emoji, stars) },
      { name: text.channel, value: `<#${message.channelId}>` },
    ],
    ...(attachment ? { images: [{ url: attachment.url }] } : {}),
    footer: text.footer,
    // A link button carries no custom id, so it is built here rather than through `controls.button`.
    rows: [buttonRow(new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(text.jump).setURL(message.url))],
  });
}

/**
 * Une réaction vient d'être ajoutée ou retirée : met le starboard à jour. Le message entre au starboard au seuil (réactions de
 * son auteur et des bots exclues), puis son compteur suit les réactions. Rien du message n'est gardé en base : seuls les
 * identifiants le sont, le texte n'existe que dans le message du starboard lui-même.
 */
export async function syncStarboard({ engagementService }: Services, reaction: MessageReaction | PartialMessageReaction): Promise<void> {
  const guildId = reaction.message.guildId;

  if (!guildId) {
    return;
  }

  const settings = await engagementService.settings(guildId);
  const emoji = parseStarboardEmoji(settings.starboardEmoji);

  if (!settings.starboardChannelId || !emoji || (reaction.emoji.id ?? reaction.emoji.name) !== emoji.key) {
    return;
  }

  const message: Message | PartialMessage = reaction.message.partial ? await reaction.message.fetch() : reaction.message;

  if (message.partial || !message.inGuild() || message.channelId === settings.starboardChannelId || message.author.bot) {
    return;
  }

  const existing = await engagementService.starboardPost(guildId, message.id);
  const total = reaction.count ?? 0;

  // Cheap guard: the reaction's total only shrinks once the author and bots are excluded.
  if (!existing && total < settings.starboardThreshold) {
    return;
  }

  if (inFlight.has(message.id)) {
    return;
  }

  inFlight.add(message.id);

  try {
    const stars =
      total > MAX_REACTORS_READ
        ? total - 1
        : [...(await reaction.users.fetch({ limit: MAX_REACTORS_READ })).values()].filter(
            (user) => !user.bot && user.id !== message.author.id,
          ).length;
    const channel = message.guild.channels.cache.get(settings.starboardChannelId);

    if (!channel?.isSendable()) {
      return;
    }

    if (existing) {
      if (existing.stars !== stars) {
        await engagementService.updateStars(guildId, message.id, stars);
        await editBoardMessage(channel, existing.boardMessageId, starboardPanel(message, stars, settings.starboardEmoji));
      }

      return;
    }

    if (stars < settings.starboardThreshold) {
      return;
    }

    const posted = await channel.send({
      components: [...starboardPanel(message, stars, settings.starboardEmoji).components],
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { parse: [] },
    });

    if (!(await engagementService.saveStarboardPost({ guildId, sourceMessageId: message.id, boardMessageId: posted.id, stars }))) {
      await posted.delete().catch(() => undefined);
    }
  } catch (error) {
    logger.warn("Starboard update failed", { guildId, error: error instanceof Error ? error.message : String(error) });
  } finally {
    inFlight.delete(message.id);
  }
}

async function editBoardMessage(channel: SendableChannels, boardMessageId: string, panel: Panel): Promise<void> {
  if (!("messages" in channel)) {
    return;
  }

  await channel.messages
    .edit(boardMessageId, { components: [...panel.components], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } })
    .catch(() => undefined);
}

/** Le message d'origine est supprimé : son exemplaire du starboard l'est aussi. */
export async function dropStarboardPost({ engagementService }: Services, guild: Guild, messageId: string): Promise<void> {
  const post = await engagementService.starboardPost(guild.id, messageId);

  if (!post) {
    return;
  }

  await engagementService.removeStarboardPost(guild.id, messageId);

  const channelId = (await engagementService.settings(guild.id)).starboardChannelId;
  const channel = channelId ? guild.channels.cache.get(channelId) : undefined;

  if (channel?.isTextBased()) {
    await channel.messages.delete(post.boardMessageId).catch(() => undefined);
  }
}
