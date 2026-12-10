import {
  MessageFlags,
  type Message,
  type MessageEditOptions,
  type SendableChannels,
  type AttachmentBuilder,
  type ChatInputCommandInteraction,
  type MessageComponentInteraction,
  type ModalSubmitInteraction,
} from "discord.js";

import type { Panel } from "@/discord/ui/panels.ts";

/** Toute interaction à laquelle le bot peut répondre : commande, composant ou modale. */
export type Repliable =
  | ChatInputCommandInteraction
  | MessageComponentInteraction
  | ModalSubmitInteraction;

type RespondOptions = Readonly<{
  /** Visible uniquement par l'auteur de la commande. */
  ephemeral?: boolean;
  files?: readonly AttachmentBuilder[];
  /** Les seuls membres que le message peut notifier ; sans cette option, les mentions du texte notifient. */
  mentions?: readonly string[];
}>;

/**
 * Seul point d'envoi des réponses : toute réponse du bot est un panneau V2.
 * Gère seul les trois états d'une interaction (neuve, différée, déjà répondue).
 */
export async function respond(
  interaction: Repliable,
  panel: Panel,
  { ephemeral = false, files = [], mentions }: RespondOptions = {},
): Promise<void> {
  const components = [...panel.components];
  const attachments = [...files];
  const allowedMentions = mentions ? { allowedMentions: { users: [...mentions] } } : {};

  if (interaction.deferred) {
    // Le caractère privé d'une réponse différée est fixé au moment de `deferReply`.
    await interaction.editReply({ components, flags: MessageFlags.IsComponentsV2, files: attachments, ...allowedMentions });
    return;
  }

  const payload = ephemeral
    ? { components, files: attachments, flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral, ...allowedMentions }
    : { components, files: attachments, flags: MessageFlags.IsComponentsV2, ...allowedMentions };

  if (interaction.replied) {
    await interaction.followUp(payload);
  } else {
    await interaction.reply(payload);
  }
}

/**
 * Remplace le message d'origine d'une commande par un nouveau panneau, plus tard (délai dépassé, arrêt du bot).
 * L'interaction doit avoir déjà reçu sa réponse.
 */
export async function editOriginal(interaction: ChatInputCommandInteraction, panel: Panel): Promise<void> {
  await interaction.editReply({ components: [...panel.components], flags: MessageFlags.IsComponentsV2 });
}

/** Une erreur n'est jamais publique : elle ne concerne que celui qui l'a provoquée. */
export function respondPrivately(
  interaction: Repliable,
  panel: Panel,
): Promise<void> {
  return respond(interaction, panel, { ephemeral: true });
}

/** Accuse réception d'un bouton ou d'un menu pour répondre plus tard (au-delà de 3 s) en modifiant son message. */
export async function acknowledge(interaction: MessageComponentInteraction): Promise<void> {
  await interaction.deferUpdate();
}

/** Remplace le message qui porte le contrôle utilisé (boutons, menus) : c'est ainsi qu'on « navigue ». */
export async function update(
  interaction: MessageComponentInteraction | ModalSubmitInteraction,
  panel: Panel,
  { mentions }: Readonly<{ mentions?: readonly string[] }> = {},
): Promise<void> {
  if (interaction.isModalSubmit() && !interaction.isFromMessage()) {
    await respond(interaction, panel, mentions ? { mentions } : {});
    return;
  }

  await interaction.update({
    components: [...panel.components],
    flags: MessageFlags.IsComponentsV2,
    ...(mentions ? { allowedMentions: { users: [...mentions] } } : {}),
  });
}

/** Publie un panneau dans un salon, sans jamais mentionner personne (les `<@id>` du texte restent inertes). Renvoie le message publié. */
export async function post(channel: SendableChannels, panel: Panel, files: readonly AttachmentBuilder[] = []): Promise<Message> {
  return channel.send({
    components: [...panel.components],
    files: [...files],
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: { parse: [] },
  });
}

/** Répond à un message d'un salon avec un panneau, sans notifier personne (ni l'auteur du message, ni les `<@id>` du texte). */
export async function replyTo(message: Message, panel: Panel): Promise<Message> {
  return message.reply({
    components: [...panel.components],
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: { parse: [], repliedUser: false },
  });
}

/** Remplace le contenu d'un message déjà publié (un événement qui avance ou se termine), sans rien notifier. */
export async function editPosted(
  channel: Readonly<{ messages: Readonly<{ edit: (id: string, options: MessageEditOptions) => Promise<unknown> }> }>,
  messageId: string,
  panel: Panel,
): Promise<void> {
  await channel.messages.edit(messageId, {
    components: [...panel.components],
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: { parse: [] },
  });
}
