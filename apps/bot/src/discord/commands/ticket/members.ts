import { SlashCommandSubcommandBuilder, type ChatInputCommandInteraction, type GuildMember, type GuildTextBasedChannel } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { messages } from "@/discord/messages.ts";
import { isSupport } from "@/discord/tools/tickets.ts";
import { errorPanel, successPanel } from "@/discord/ui/panels.ts";
import { respondPrivately } from "@/discord/ui/replies.ts";

const text = messages.ticket;

/** Ajoute ou retire l'accès d'un membre au ticket du salon ; réservé à l'équipe de support. */
async function changeAccess(interaction: ChatInputCommandInteraction, context: HandlerContext, add: boolean): Promise<void> {
  const channel = interaction.channel as GuildTextBasedChannel | null;
  const invoker = interaction.member as GuildMember | null;

  if (!channel || !interaction.guildId || !invoker || !("permissionOverwrites" in channel)) {
    return;
  }

  const ticket = await context.toolsService.store.ticketByChannel(channel.id);

  if (!ticket || ticket.status !== "open") {
    await respondPrivately(interaction, errorPanel({ category: "community", title: text.notTicketTitle, description: text.notTicket }));
    return;
  }

  const settings = await context.toolsService.ticketSettings(interaction.guildId);

  if (!isSupport(invoker, settings.supportRoleIds)) {
    await respondPrivately(interaction, errorPanel({ category: "community", title: text.forbiddenTitle, description: text.supportOnly }));
    return;
  }

  const target = interaction.options.getUser("member", true);

  if (add) {
    await channel.permissionOverwrites.edit(target.id, {
      ViewChannel: true,
      SendMessages: true,
      ReadMessageHistory: true,
      AttachFiles: true,
    });
  } else if (target.id !== ticket.openerId) {
    await channel.permissionOverwrites.delete(target.id);
  }

  await respondPrivately(
    interaction,
    successPanel({
      category: "community",
      title: text.okTitle,
      description: add ? text.added(`<@${target.id}>`) : text.removed(`<@${target.id}>`),
    }),
  );
}

const build = (name: string, description: string) =>
  new SlashCommandSubcommandBuilder()
    .setName(name)
    .setDescription(description)
    .addUserOption((option) => option.setName("member").setDescription(text.memberOption).setRequired(true))
    .toJSON();

export const ticketAddCommand: Command = {
  definition: build("add", text.addDescription),
  requiredRole: "member",
  execute: (interaction, context) => changeAccess(interaction, context, true),
};

export const ticketRemoveCommand: Command = {
  definition: build("remove", text.removeDescription),
  requiredRole: "member",
  execute: (interaction, context) => changeAccess(interaction, context, false),
};
