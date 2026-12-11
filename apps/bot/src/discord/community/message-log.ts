import {
  AttachmentBuilder,
  type Attachment,
  type Collection,
  type Message,
  type PartialMessage,
  type ReadonlyCollection,
  type Snowflake,
} from "discord.js";

import { openServerLog, publish, type OpenLog } from "@/discord/community/log-channel.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { logs } from "@/domain/community/community-types.ts";
import { messages } from "@/discord/messages.ts";
import { clamp, createPanel, type Panel, type PanelField } from "@/discord/ui/panels.ts";
import { MAX_CONTENT_LENGTH, MAX_FILE_BYTES, MAX_MESSAGE_FILE_BYTES, type CachedFile } from "@/domain/community/message-cache.ts";
import { fetchBytes } from "@/shared/fetch-bytes.ts";

const text = messages.messageLog;
/** Extrait affiché par message : le journal n'est pas une archive. */
const EXCERPT_LENGTH = 900;
/** Délai de téléchargement d'une pièce jointe. */
const DOWNLOAD_TIMEOUT_MS = 10_000;
/** Seules les pièces jointes hébergées par Discord sont téléchargées : l'adresse vient de Discord, on le vérifie quand même. */
const DISCORD_CDN = /^https:\/\/(cdn\.discordapp\.com|media\.discordapp\.net)\//;
/** Messages détaillés dans le résumé d'une suppression groupée. */
const BULK_DETAILS = 8;

type AnyMessage = Message | PartialMessage;

/** Un texte cité (le Markdown et les mentions du message ne s'appliquent pas), coupé, jamais vide. */
export function excerpt(body: string): string {
  const trimmed = body.trim();

  return trimmed
    ? clamp(trimmed, EXCERPT_LENGTH)
        .split("\n")
        .map((line) => `> ${line}`)
        .join("\n")
    : `-# ${text.noText}`;
}

const fileOf = (attachment: Attachment): CachedFile => ({
  name: attachment.name,
  url: attachment.url,
  size: attachment.size,
  contentType: attachment.contentType ?? null,
});

/** Télécharge les pièces jointes d'un message gardé (une par une, dans la limite d'envoi de Discord) ; en cas d'échec, on les listera avec leur lien. */
async function downloadFiles(context: HandlerContext, guildId: string, messageId: string, files: readonly CachedFile[]): Promise<void> {
  let budget = MAX_MESSAGE_FILE_BYTES;

  for (const [index, file] of files.entries()) {
    if (file.size > MAX_FILE_BYTES || file.size > budget || !DISCORD_CDN.test(file.url)) {
      continue;
    }

    const bytes = await fetchBytes(file.url, { timeoutMs: DOWNLOAD_TIMEOUT_MS, maxBytes: Math.min(MAX_FILE_BYTES, budget) });

    if (bytes && context.messageCache.attachData(guildId, messageId, index, bytes, Date.now())) {
      budget -= bytes.byteLength;
    }
  }
}

/** Les réglages du journal pour les messages ; `null` s'il est fermé ou sans messages (la mémoire du serveur est alors vidée). */
async function openLog(context: HandlerContext, guildId: string): Promise<OpenLog | null> {
  const settings = await openServerLog(context, guildId);

  if (!settings || !(logs(settings, "message_edit") || logs(settings, "message_delete"))) {
    context.messageCache.forgetGuild(guildId);

    return null;
  }

  return settings;
}

const link = (guildId: string, channelId: string, messageId: string) => `https://discord.com/channels/${guildId}/${channelId}/${messageId}`;

function whereFields(authorId: string | null, channelId: string): PanelField[] {
  return [...(authorId ? [{ name: text.author, value: `<@${authorId}>` }] : []), { name: text.channel, value: `<#${channelId}>` }];
}

/**
 * Garde le message en mémoire pour pouvoir le montrer s'il est modifié ou supprimé. Sans effet si le journal est fermé.
 * Les pièces jointes sont téléchargées en arrière-plan (seulement si les suppressions sont journalisées) : l'événement
 * n'attend pas, `downloads` permet de les attendre.
 */
export async function rememberMessage(context: HandlerContext, message: Message<true>): Promise<{ downloads: Promise<void> }> {
  const settings = await openLog(context, message.guildId);
  const none = { downloads: Promise.resolve() };

  if (!settings || message.channelId === settings.channelId) {
    return none;
  }

  const files = [...message.attachments.values()].map(fileOf);

  context.messageCache.remember({
    id: message.id,
    guildId: message.guildId,
    channelId: message.channelId,
    authorId: message.author.id,
    text: message.content,
    files,
    createdAt: message.createdTimestamp,
  });

  if (!logs(settings, "message_delete") || files.length === 0) {
    return none;
  }

  return { downloads: downloadFiles(context, message.guildId, message.id, files).catch(() => undefined) };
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
  const previous = context.messageCache.edit(guildId, current.id, current.content, now);
  const before = previous ? previous.text : oldMessage.partial ? null : oldMessage.content;

  if (!previous) {
    // Un message que le journal ne connaissait pas : on le garde pour la suite.
    context.messageCache.remember({
      id: current.id,
      guildId,
      channelId: current.channelId,
      authorId: current.author.id,
      text: current.content,
      files: [...current.attachments.values()].map(fileOf),
      createdAt: current.createdTimestamp,
    });
  }

  // Aperçu de lien ou d'image ajouté par Discord : le texte n'a pas bougé, rien à journaliser.
  if (before === current.content || (before === null && current.editedTimestamp === null)) {
    return;
  }

  if (!logs(settings, "message_edit")) {
    return;
  }

  await publish(
    current.client,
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
  );
}

type Known = Readonly<{ authorId: string | null; body: string; files: readonly CachedFile[]; data: readonly (Uint8Array | null)[] }>;

/** Ce que l'on sait d'un message supprimé : la copie en mémoire, sinon le message lui-même s'il n'est pas partiel (sans octets). */
function knownContent(cached: Known | null, message: AnyMessage): Known | null {
  if (cached) {
    return cached;
  }

  if (message.partial) {
    return null;
  }

  const files = [...message.attachments.values()].map(fileOf);

  return { authorId: message.author.id, body: message.content.slice(0, MAX_CONTENT_LENGTH), files, data: files.map(() => null) };
}

const safeName = (name: string, index: number) => `${index + 1}-${name.replace(/[^\w.-]+/g, "_").slice(-80) || "fichier"}`;
const isImage = (file: CachedFile) => /^image\/(png|jpe?g|gif|webp)$/.test(file.contentType ?? "");

/** Les pièces jointes renvoyées (celles dont on a les octets) et, pour les autres, leur nom avec leur lien. */
function attachmentsOf(known: Known): {
  uploads: AttachmentBuilder[];
  images: { url: string; description: string }[];
  files: string[];
  links: string[];
} {
  const result = {
    uploads: [] as AttachmentBuilder[],
    images: [] as { url: string; description: string }[],
    files: [] as string[],
    links: [] as string[],
  };

  known.files.forEach((file, index) => {
    const bytes = known.data[index];

    if (!bytes) {
      result.links.push(`[${file.name}](${file.url})`);

      return;
    }

    const name = safeName(file.name, index);
    result.uploads.push(new AttachmentBuilder(Buffer.from(bytes), { name, description: file.name }));

    if (isImage(file)) {
      result.images.push({ url: `attachment://${name}`, description: file.name });
    } else {
      result.files.push(`attachment://${name}`);
    }
  });

  return result;
}

/** Un message supprimé : son contenu, son auteur et ses pièces jointes (renvoyées), quand on les connaît. */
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
  const known = knownContent(
    cached ? { authorId: cached.authorId, body: cached.text, files: cached.files, data: cached.data } : null,
    message,
  );

  if (!logs(settings, "message_delete") || !known || (!message.partial && message.author.bot)) {
    return;
  }

  const attachments = attachmentsOf(known);

  await publish(
    message.client,
    guildId,
    settings.channelId,
    createPanel({
      category: "community",
      tone: "danger",
      title: text.deletedTitle,
      fields: [
        ...whereFields(known.authorId, message.channelId),
        { name: text.body, value: excerpt(known.body) },
        ...(attachments.links.length > 0 ? [{ name: text.notResent, value: attachments.links.join("\n") }] : []),
      ],
      images: attachments.images,
      files: attachments.files,
      footer: text.footer,
      timestamp: true,
    }),
    attachments.uploads,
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
    const taken = context.messageCache.take(guildId, message.id, now);
    const known = knownContent(taken ? { authorId: taken.authorId, body: taken.text, files: taken.files, data: [] } : null, message);

    return known && !(!message.partial && message.author.bot) ? [known] : [];
  });

  if (!logs(settings, "message_delete")) {
    return;
  }

  const shown = details.slice(0, BULK_DETAILS);

  await publish(
    first.client,
    guildId,
    settings.channelId,
    createPanel({
      category: "community",
      tone: "danger",
      title: text.bulkTitle(deleted.size),
      fields: [
        { name: text.channel, value: `<#${first.channelId}>` },
        ...shown.map((known) => ({
          name: known.authorId ? `<@${known.authorId}>` : text.author,
          value: [excerpt(known.body), ...(known.files.length > 0 ? [`-# ${text.attachments(known.files.length)}`] : [])].join("\n"),
        })),
        ...(details.length > shown.length ? [{ name: "…", value: text.more(details.length - shown.length) }] : []),
      ],
      footer: text.footer,
      timestamp: true,
    }),
  );
}
