import { ChannelType, SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { botCanPost } from "@/discord/engagement/permissions.ts";
import { refusalOf } from "@/discord/engagement/refusals.ts";
import { postSticky } from "@/discord/engagement/sticky.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { errorPanel, successPanel } from "@/discord/ui/panels.ts";
import { respondPrivately } from "@/discord/ui/replies.ts";
import { MAX_STICKY_LENGTH } from "@/domain/engagement/engagement-rules.ts";

const text = messages.engagement.sticky;

/** `/sticky set` : épingle un texte en bas d'un salon (un par salon, dix par serveur). */
export const stickySetCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("set")
    .setDescription(text.setDescription)
    .addChannelOption((option) =>
      option
        .setName("channel")
        .setDescription(text.channelOption)
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        .setRequired(true),
    )
    .addStringOption((option) => option.setName("text").setDescription(text.textOption).setRequired(true).setMaxLength(MAX_STICKY_LENGTH))
    .toJSON(),
  requiredRole: "admin",
  async execute(interaction, context) {
    const guildId = guildIdOf(interaction);
    const channel = interaction.options.getChannel("channel", true);
    const mention = `<#${channel.id}>`;

    if (!botCanPost(interaction.guild, channel.id)) {
      await respondPrivately(
        interaction,
        errorPanel({ category: "community", title: text.errorTitle, description: text.missingPermission(mention) }),
      );
      return;
    }

    const content = interaction.options.getString("text", true).replaceAll("\\n", "\n");
    const saved = await refusalOf(() => context.engagementService.setSticky(guildId, channel.id, content));

    if (!saved.ok) {
      await respondPrivately(interaction, saved.panel);
      return;
    }

    const sticky = await context.engagementService.stickyFor(guildId, channel.id);
    const target = interaction.guild?.channels.cache.get(channel.id);

    if (sticky && target?.isSendable()) {
      await postSticky(context, target, sticky);
    }

    await respondPrivately(interaction, successPanel({ category: "community", title: text.title, description: text.setDone(mention) }));
  },
};

/** `/sticky remove` : retire le message épinglé d'un salon et supprime son dernier exemplaire. */
export const stickyRemoveCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("remove")
    .setDescription(text.removeDescription)
    .addChannelOption((option) =>
      option
        .setName("channel")
        .setDescription(text.channelOption)
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        .setRequired(true),
    )
    .toJSON(),
  requiredRole: "admin",
  async execute(interaction, { engagementService }) {
    const guildId = guildIdOf(interaction);
    const channel = interaction.options.getChannel("channel", true);
    const mention = `<#${channel.id}>`;
    const removed = await engagementService.removeSticky(guildId, channel.id);

    if (!removed) {
      await respondPrivately(
        interaction,
        errorPanel({ category: "community", title: text.errorTitle, description: text.removeMissing(mention) }),
      );
      return;
    }

    const target = interaction.guild?.channels.cache.get(channel.id);

    if (removed.lastMessageId && target?.isTextBased()) {
      await target.messages.delete(removed.lastMessageId).catch(() => undefined);
    }

    await respondPrivately(interaction, successPanel({ category: "community", title: text.title, description: text.removeDone(mention) }));
  },
};
