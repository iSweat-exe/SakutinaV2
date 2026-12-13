import { ChannelType, PermissionFlagsBits, SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { errorPanel, successPanel } from "@/discord/ui/panels.ts";
import { respondPrivately } from "@/discord/ui/replies.ts";

const text = messages.counting;

/** `/counting set` : ouvre le compteur infini dans le salon choisi (un seul par serveur ; le précédent est remplacé). */
export const countingSetCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("set")
    .setDescription(text.setDescription)
    .addChannelOption((option) =>
      option.setName("channel").setDescription(text.channelOption).addChannelTypes(ChannelType.GuildText).setRequired(true),
    )
    .toJSON(),
  requiredRole: "admin",
  async execute(interaction, { communityService }) {
    const guildId = guildIdOf(interaction);
    const channel = interaction.options.getChannel("channel", true);
    const mention = `<#${channel.id}>`;
    const me = interaction.guild?.members.me;
    const resolved = interaction.guild?.channels.cache.get(channel.id);

    // The bot must be able to delete wrong numbers and read the previous message, or the counter silently does nothing.
    const permissions = me && resolved ? resolved.permissionsFor(me) : null;
    const needed = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageMessages];

    if (!permissions || !needed.every((flag) => permissions.has(flag))) {
      await respondPrivately(
        interaction,
        errorPanel({ category: "community", title: text.errorTitle, description: text.missingPermission(mention) }),
      );
      return;
    }

    await communityService.setCountingChannel(guildId, channel.id);
    await respondPrivately(interaction, successPanel({ category: "community", title: text.title, description: text.setDone(mention) }));
  },
};
