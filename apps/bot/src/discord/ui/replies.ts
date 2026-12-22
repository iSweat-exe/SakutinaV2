import {
  MessageFlags,
  type Message,
  type MessageCreateOptions,
  type MessageEditOptions,
  type SendableChannels,
  type AttachmentBuilder,
  type ChatInputCommandInteraction,
  type MessageComponentInteraction,
  type ModalSubmitInteraction,
  type WebhookMessageCreateOptions,
} from "discord.js";

import { clamp } from "@/discord/ui/panels.ts";

import type { Panel } from "@/discord/ui/panels.ts";

/** Toute interaction à laquelle le bot peut répondre : commande, composant ou modale. */
export type Repliable = ChatInputCommandInteraction | MessageComponentInteraction | ModalSubmitInteraction;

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
 * Remplace le message d'origine d'une commande ou d'un bouton par un nouveau panneau, plus tard (délai dépassé, arrêt du
 * bot, travail long). L'interaction doit avoir déjà reçu sa réponse.
 */
export async function editOriginal(interaction: Repliable, panel: Panel): Promise<void> {
  await interaction.editReply({ components: [...panel.components], flags: MessageFlags.IsComponentsV2 });
}

/** Une erreur n'est jamais publique : elle ne concerne que celui qui l'a provoquée. */
export function respondPrivately(interaction: Repliable, panel: Panel): Promise<void> {
  return respond(interaction, panel, { ephemeral: true });
}

/** Accuse réception d'un bouton ou d'un menu pour répondre plus tard (au-delà de 3 s) en modifiant son message. */
export async function acknowledge(interaction: MessageComponentInteraction): Promise<void> {
  await interaction.deferUpdate();
}

/** Acknowledges a button or a menu with a private answer to come, leaving its message as it is. */
export async function acknowledgePrivately(interaction: MessageComponentInteraction): Promise<void> {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
}

/** A private message after an interaction already acknowledged, without touching the message it came from. */
export async function followUpPrivately(interaction: Repliable, panel: Panel): Promise<void> {
  await interaction.followUp({
    components: [...panel.components],
    flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    allowedMentions: { parse: [] },
  });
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

/** Publie un panneau en notifiant seulement les membres donnés (félicitations aux gagnants d'un giveaway). */
export async function postMentioning(channel: SendableChannels, panel: Panel, mentions: readonly string[]): Promise<Message> {
  return channel.send({
    components: [...panel.components],
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: { users: [...mentions] },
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

/**
 * Répond publiquement à l'interaction et renvoie le message publié (une réaction ne se pose pas sur une réponse privée).
 * Une réponse déjà différée en privé est remplacée par un message public.
 */
export async function respondPublic(interaction: Repliable, panel: Panel): Promise<Message> {
  const payload = { components: [...panel.components], flags: MessageFlags.IsComponentsV2 as const, allowedMentions: { parse: [] } };

  if (interaction.deferred) {
    await interaction.deleteReply().catch(() => undefined);

    return interaction.followUp(payload);
  }

  if (interaction.replied) {
    return interaction.followUp(payload);
  }

  await interaction.reply(payload);

  return interaction.fetchReply();
}

/** Modifie une réponse publiée avec le jeton de l'interaction (valable 15 min, sans permission dans le salon). */
export async function editViaInteraction(interaction: Repliable, messageId: string, panel: Panel): Promise<void> {
  await interaction.webhook.editMessage(messageId, { components: [...panel.components], flags: MessageFlags.IsComponentsV2 });
}

/** Supprime un message publié par l'interaction (son jeton vaut 15 minutes). */
export async function deleteViaInteraction(interaction: Repliable, messageId: string): Promise<void> {
  await interaction.webhook.deleteMessage(messageId);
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

/** Publie un sondage natif de Discord : il ne se combine pas avec les panneaux V2, c'est donc le seul message qui n'en est pas un. */
export async function replyWithPoll(
  interaction: ChatInputCommandInteraction,
  poll: Readonly<{ question: string; answers: readonly string[]; hours: number; multiple: boolean }>,
): Promise<void> {
  await interaction.reply({
    poll: {
      question: { text: poll.question },
      answers: poll.answers.map((text) => ({ text })),
      duration: poll.hours,
      allowMultiselect: poll.multiple,
    },
  });
}

/** Envoie un panneau en message privé (accueil) ; l'appelant gère le refus d'un membre qui les a fermés. */
export async function sendDirect(
  target: Readonly<{ send: (options: MessageCreateOptions) => Promise<unknown> }>,
  panel: Panel,
): Promise<void> {
  await target.send({ components: [...panel.components], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } });
}

/**
 * Publishes a plain text through a webhook under a name chosen by the server's staff (automations): the custom sender name is the
 * point, and it is the one place where the bot sends plain text. No mention notifies anyone.
 */
export async function postViaWebhook(
  hook: Readonly<{ send: (options: WebhookMessageCreateOptions) => Promise<unknown> }>,
  username: string,
  text: string,
): Promise<void> {
  await hook.send({ content: clamp(text, 2_000), username: clamp(username, 80), allowedMentions: { parse: [] } });
}
