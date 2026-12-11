import {
  ChannelType,
  PermissionFlagsBits,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type Guild,
  type GuildMember,
  type OverwriteResolvable,
  type TextChannel,
} from "discord.js";

import { encodeId } from "@/discord/components/custom-id.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { messages } from "@/discord/messages.ts";
import { createPanel, errorPanel, successPanel } from "@/discord/ui/panels.ts";
import { button, buttonRow } from "@/discord/ui/controls.ts";
import { post, respondPrivately } from "@/discord/ui/replies.ts";
import { ticketChannelName } from "@/domain/tools/tools-rules.ts";
import { logger } from "@/shared/logger.ts";

const text = messages.ticket;
/** Le salon est supprimé quelques secondes après la fermeture : le temps de lire le message. */
const DELETE_DELAY_MS = 5_000;
const MEMBER_ALLOW = [
  PermissionFlagsBits.ViewChannel,
  PermissionFlagsBits.SendMessages,
  PermissionFlagsBits.ReadMessageHistory,
  PermissionFlagsBits.AttachFiles,
  PermissionFlagsBits.EmbedLinks,
];

/** Identifiants des boutons publics : personne n'en est « propriétaire », le routeur est prévenu par `anyone`. */
export const ticketOpenId = () => encodeId("tk", "open", "0");
export const ticketCloseId = () => encodeId("tk", "close", "0");

/** Faire partie de l'équipe : un rôle de support, ou une permission de gestion du serveur. */
export function isSupport(member: GuildMember, supportRoleIds: readonly string[]): boolean {
  return (
    member.permissions.has(PermissionFlagsBits.Administrator) ||
    member.permissions.has(PermissionFlagsBits.ManageChannels) ||
    supportRoleIds.some((roleId) => member.roles.cache.has(roleId))
  );
}

async function logTicket(guild: Guild, channelId: string | null, line: string): Promise<void> {
  const channel = channelId ? guild.channels.cache.get(channelId) : undefined;

  if (!channel?.isSendable()) {
    return;
  }

  await post(channel, createPanel({ category: "admin", title: text.closedTitle, description: line })).catch(() => undefined);
}

/** Publie le panneau d'ouverture (titre et texte venus du panneau web) dans le salon de la commande. */
export async function postTicketPanel(interaction: ChatInputCommandInteraction, context: HandlerContext): Promise<void> {
  const guildId = interaction.guildId!;
  const settings = await context.toolsService.ticketSettings(guildId);
  const channel = interaction.channel;

  if (!settings.enabled) {
    await respondPrivately(interaction, errorPanel({ category: "admin", title: text.offTitle, description: text.off }));
    return;
  }

  if (!channel?.isSendable()) {
    await respondPrivately(interaction, errorPanel({ category: "admin", title: text.errorTitle, description: text.panelFailed }));
    return;
  }

  try {
    await post(
      channel,
      createPanel({
        category: "community",
        title: settings.panelTitle,
        description: settings.panelText,
        rows: [buttonRow(button({ id: ticketOpenId(), label: text.openButton, intent: "primary" }))],
      }),
    );
  } catch {
    await respondPrivately(interaction, errorPanel({ category: "admin", title: text.errorTitle, description: text.panelFailed }));
    return;
  }

  await respondPrivately(interaction, successPanel({ category: "admin", title: text.okTitle, description: text.panelPosted }));
}

/** Ouvre un ticket : un salon privé du membre et de l'équipe, dans la catégorie choisie. */
export async function openTicket(interaction: ButtonInteraction, context: HandlerContext): Promise<void> {
  const { guild, member } = interaction;

  if (!guild || !member || !("roles" in member)) {
    return;
  }

  const { toolsService } = context;
  const settings = await toolsService.ticketSettings(guild.id);

  if (!settings.enabled) {
    await respondPrivately(interaction, errorPanel({ category: "community", title: text.offTitle, description: text.off }));
    return;
  }

  if ((await toolsService.store.openTicketsOf(guild.id, interaction.user.id)) >= settings.maxOpen) {
    await respondPrivately(
      interaction,
      errorPanel({ category: "community", title: text.limitTitle, description: text.limit(settings.maxOpen) }),
    );
    return;
  }

  const me = guild.members.me;
  const supportRoles = settings.supportRoleIds.filter((roleId) => guild.roles.cache.has(roleId));
  const overwrites: OverwriteResolvable[] = [
    { id: guild.id, deny: [PermissionFlagsBits.ViewChannel] },
    { id: interaction.user.id, allow: MEMBER_ALLOW },
    ...supportRoles.map((id) => ({ id, allow: MEMBER_ALLOW })),
    ...(me ? [{ id: me.id, allow: [...MEMBER_ALLOW, PermissionFlagsBits.ManageChannels] }] : []),
  ];
  const parent =
    settings.categoryId && guild.channels.cache.get(settings.categoryId)?.type === ChannelType.GuildCategory ? settings.categoryId : null;

  let channel: TextChannel;

  try {
    channel = await guild.channels.create({
      name: ticketChannelName(0, interaction.user.username),
      type: ChannelType.GuildText,
      parent,
      permissionOverwrites: overwrites,
      reason: `Ticket de ${interaction.user.username}`,
    });
  } catch (error) {
    logger.warn("Could not create a ticket channel", { guildId: guild.id, error: error instanceof Error ? error.message : String(error) });
    await respondPrivately(
      interaction,
      errorPanel({ category: "community", title: text.createFailedTitle, description: text.createFailed }),
    );
    return;
  }

  let number: number;

  try {
    number = (
      await toolsService.store.createTicket({ guildId: guild.id, channelId: channel.id, openerId: interaction.user.id, at: new Date() })
    ).number;
  } catch (error) {
    await channel.delete().catch(() => undefined);
    throw error;
  }

  await channel.setName(ticketChannelName(number, interaction.user.username)).catch(() => undefined);
  await post(
    channel,
    createPanel({
      category: "community",
      title: text.welcomeTitle(number),
      description: text.welcome(
        `<@${interaction.user.id}>`,
        supportRoles.length > 0 ? supportRoles.map((id) => `<@&${id}>`).join(" ") : "L'équipe",
      ),
      rows: [buttonRow(button({ id: ticketCloseId(), label: text.closeButton, intent: "danger" }))],
    }),
  ).catch(() => undefined);
  await logTicket(guild, settings.logChannelId, text.openedLog(number, `<@${interaction.user.id}>`, `<#${channel.id}>`));
  await respondPrivately(
    interaction,
    successPanel({ category: "community", title: text.okTitle, description: text.opened(`<#${channel.id}>`) }),
  );
}

/** Ferme le ticket du salon : réservé à son créateur et à l'équipe ; le salon disparaît juste après. */
export async function closeTicket(interaction: ButtonInteraction | ChatInputCommandInteraction, context: HandlerContext): Promise<void> {
  const { guild, channelId } = interaction;
  const member = interaction.member as GuildMember | null;

  if (!guild || !channelId || !member) {
    return;
  }

  const { toolsService } = context;
  const ticket = await toolsService.store.ticketByChannel(channelId);

  if (!ticket || ticket.status !== "open") {
    await respondPrivately(interaction, errorPanel({ category: "community", title: text.notTicketTitle, description: text.notTicket }));
    return;
  }

  const settings = await toolsService.ticketSettings(guild.id);

  if (ticket.openerId !== interaction.user.id && !isSupport(member, settings.supportRoleIds)) {
    await respondPrivately(interaction, errorPanel({ category: "community", title: text.forbiddenTitle, description: text.forbidden }));
    return;
  }

  const closed = await toolsService.store.closeTicket(channelId, interaction.user.id, new Date());

  if (!closed) {
    return;
  }

  await respondPrivately(interaction, successPanel({ category: "community", title: text.okTitle, description: text.closing }));
  await logTicket(guild, settings.logChannelId, text.closedLog(closed.number, `<@${interaction.user.id}>`, `<@${closed.openerId}>`));

  const channel = guild.channels.cache.get(channelId);
  setTimeout(() => void channel?.delete(`Ticket n°${closed.number} fermé`).catch(() => undefined), DELETE_DELAY_MS);
}
