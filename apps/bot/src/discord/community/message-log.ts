import type { Collection, Message, PartialMessage, ReadonlyCollection, Snowflake } from "discord.js";

import type { HandlerContext } from "@/discord/handler-context.ts";
import { messages } from "@/discord/messages.ts";
import { clamp, createPanel, type Panel, type PanelField } from "@/discord/ui/panels.ts";
import { post } from "@/discord/ui/replies.ts";
import type { MessageLogSettings } from "@/domain/community/community-types.ts";
import { MAX_CONTENT_LENGTH, type CachedMessage } from "@/domain/community/message-cache.ts";
import { logger } from "@/shared/logger.ts";

const text = messages.messageLog;
/** Extrait affiché par message : le journal n'est pas une archive. */
const EXCERPT_LENGTH = 900;
/** Messages détaillés dans le résumé d'une suppression groupée. */
const BULK_DETAILS = 8;

type AnyMessage = Message | PartialMessage;

/** Un texte cité (le Markdown et les mentions du message ne s'appliquent pas), coupé, jamais vide. */
export function excerpt(body: string): string {
  const trimmed = body.trim();

  return trimmed ? clamp(trimmed, EXCERPT_LENGTH).split("\n").map((line) => `> ${line}`).join("\n") : `-# ${text.noText}`;
}

/** Les réglages du journal de ce serveur ; `null` s'il est fermé (la mémoire du serveur est alors vidée). */
async function openLog(context: HandlerContext, guildId: string): Promise<MessageLogSettings & { channelId: string } | null> {
  const { messageLog } = await context.communityService.settings(guildId);

  if (!messageLog.enabled || !messageLog.channelId || !(messageLog.logEdits || messageLog.logDeletes)) {
    context.messageCache.forgetGuild(guildId);

    return null;
  }

  return { ...messageLog, channelId: messageLog.channelId };
}

async function publish(context: HandlerContext, guildId: string, channelId: string, panel: Panel, client: Message["client"]): Promise<void> {
  const channel = client.guilds.cache.get(guildId)?.channels.cache.get(channelId);

  // Le salon du journal est celui de ce serveur : jamais un salon d'ailleurs.
  if (!channel || !channel.isSendable()) {
    logger.warn("Message log channel is not available", { guildId, channelId });

    return;
  }

  await post(channel, panel).catch((error: unknown) =>
    logger.warn("Could not write to the message log channel", { guildId, error: error instanceof Error ? error.message : String(error) }),
  );
}

const link = (guildId: string, channelId: string, messageId: string) => `https://discord.com/channels/${guildId}/${channelId}/${messageId}`;

function whereFields(authorId: string | null, channelId: string): PanelField[] {
  return [
    ...(authorId ? [{ name: text.author, value: `<@${authorId}>` }] : []),
    { name: text.channel, value: `<#${channelId}>` },
  ];
}

/** Garde le message en mémoire pour pouvoir le montrer s'il est modifié ou supprimé. Sans effet si le journal est fermé. */
export async function rememberMessage(context: HandlerContext, message: Message<true>): Promise<void> {
  const settings = await openLog(context, message.guildId);

  if (!settings || message.channelId === settings.channelId) {
    return;
  }

  context.messageCache.remember({
    id: message.id,
    guildId: message.guildId,
    channelId: message.channelId,
    authorId: message.author.id,
    text: message.content,
    attachments: message.attachments.size,
    createdAt: message.createdTimestamp,
  });
}

/** Un message modifié : avant et après, si son contenu a vraiment changé. */
export async function logEdit(context: HandlerContext, oldMessage: AnyMessage, newMessage: AnyMessage): Promise<void> {
  const guildId = newMessage.guildId;

  if (!guildId) {
    return;
  }

  const settings = await openLog(context, guildId);

  if (!settings || newMessage.channelId === settings.channelId) {
    return;
  }

  const current = newMessage.partial ? await newMessage.fetch().catch(() => null) : newMessage;

  if (!current || current.author.bot) {
    return;
  }

  const now = Date.now();
  const previous = context.messageCache.edit(guildId, current.id, current.content, current.attachments.size, now);
  const before = previous ? previous.text : oldMessage.partial ? null : oldMessage.content;

  if (!previous) {
    // Un message que le journal ne connaissait pas : on le garde pour la suite.
    context.messageCache.remember({
      id: current.id,
      guildId,
      channelId: current.channelId,
      authorId: current.author.id,
      text: current.content,
      attachments: current.attachments.size,
      createdAt: current.createdTimestamp,
    });
  }

  // Aperçu de lien ou d'image ajouté par Discord : le texte n'a pas bougé, rien à journaliser.
  if (before === current.content || (before === null && current.editedTimestamp === null)) {
    return;
  }

  if (!settings.logEdits) {
    return;
  }

  await publish(
    context,
    guildId,
    settings.channelId,
    createPanel({
      category: "community",
      tone: "warning",
      title: text.editedTitle,
      fields: [
        ...whereFields(current.author.id, current.channelId),
        { name: text.before, value: before === null ? `-# ${text.unknownContent}` : excerpt(before) },
        { name: text.after, value: excerpt(current.content) },
        { name: text.messageLink, value: link(guildId, current.channelId, current.id) },
      ],
      footer: text.footer,
      timestamp: true,
    }),
    current.client,
  );
}

/** Ce que l'on sait d'un message supprimé : la copie en mémoire, sinon le message lui-même s'il n'est pas partiel. */
function knownContent(cached: CachedMessage | null, message: AnyMessage): { authorId: string | null; body: string; attachments: number } | null {
  if (cached) {
    return { authorId: cached.authorId, body: cached.text, attachments: cached.attachments };
  }

  return message.partial ? null : { authorId: message.author.id, body: message.content.slice(0, MAX_CONTENT_LENGTH), attachments: message.attachments.size };
}

/** Un message supprimé : son contenu et son auteur, quand on les connaît. */
export async function logDelete(context: HandlerContext, message: AnyMessage): Promise<void> {
  const guildId = message.guildId;

  if (!guildId) {
    return;
  }

  const settings = await openLog(context, guildId);

  if (!settings || message.channelId === settings.channelId) {
    return;
  }

  // Le message est supprimé : la copie en mémoire n'a plus de raison d'exister, qu'on la journalise ou non.
  const cached = context.messageCache.take(guildId, message.id, Date.now());
  const known = knownContent(cached, message);

  if (!settings.logDeletes || !known || (!message.partial && message.author.bot)) {
    return;
  }

  await publish(
    context,
    guildId,
    settings.channelId,
    createPanel({
      category: "community",
      tone: "danger",
      title: text.deletedTitle,
      fields: [
        ...whereFields(known.authorId, message.channelId),
        { name: text.body, value: excerpt(known.body) },
        ...(known.attachments > 0 ? [{ name: text.attachments(known.attachments), value: "—" }] : []),
      ],
      footer: text.footer,
      timestamp: true,
    }),
    message.client,
  );
}

/** Suppression groupée (purge, nettoyage) : le nombre de messages et, quand on les connaît, un extrait des premiers. */
export async function logBulkDelete(
  context: HandlerContext,
  deleted: ReadonlyCollection<Snowflake, AnyMessage> | Collection<Snowflake, AnyMessage>,
): Promise<void> {
  const first = deleted.first();
  const guildId = first?.guildId;

  if (!first || !guildId) {
    return;
  }

  const settings = await openLog(context, guildId);

  if (!settings || first.channelId === settings.channelId) {
    return;
  }

  const now = Date.now();
  const details = [...deleted.values()].flatMap((message) => {
    const known = knownContent(context.messageCache.take(guildId, message.id, now), message);

    return known && !(!message.partial && message.author.bot) ? [known] : [];
  });

  if (!settings.logDeletes) {
    return;
  }

  const shown = details.slice(0, BULK_DETAILS);

  await publish(
    context,
    guildId,
    settings.channelId,
    createPanel({
      category: "community",
      tone: "danger",
      title: text.bulkTitle(deleted.size),
      fields: [
        { name: text.channel, value: `<#${first.channelId}>` },
        ...shown.map((known) => ({ name: known.authorId ? `<@${known.authorId}>` : text.author, value: excerpt(known.body) })),
        ...(details.length > shown.length ? [{ name: "…", value: text.more(details.length - shown.length) }] : []),
      ],
      footer: text.footer,
      timestamp: true,
    }),
    first.client,
  );
}
