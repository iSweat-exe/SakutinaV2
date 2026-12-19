import { ChannelType, SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { botCanPost } from "@/discord/engagement/permissions.ts";
import { refusalOf } from "@/discord/engagement/refusals.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { errorPanel, successPanel } from "@/discord/ui/panels.ts";
import { respondPrivately } from "@/discord/ui/replies.ts";
import { DEFAULT_STARBOARD_EMOJI, MAX_STARBOARD_THRESHOLD, MIN_STARBOARD_THRESHOLD } from "@/domain/engagement/engagement-rules.ts";

const text = messages.engagement.starboard;

/** `/starboard set` : le salon, le seuil et l'emoji du starboard du serveur. */
export const starboardSetCommand: Command = {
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
    .addIntegerOption((option) =>
      option
        .setName("threshold")
        .setDescription(text.thresholdOption)
        .setMinValue(MIN_STARBOARD_THRESHOLD)
        .setMaxValue(MAX_STARBOARD_THRESHOLD),
    )
    .addStringOption((option) => option.setName("emoji").setDescription(text.emojiOption).setMaxLength(40))
    .toJSON(),
  requiredRole: "admin",
  async execute(interaction, { engagementService }) {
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

    const current = await engagementService.settings(guildId);
    const threshold = interaction.options.getInteger("threshold") ?? current.starboardThreshold;
    const emoji = interaction.options.getString("emoji") ?? DEFAULT_STARBOARD_EMOJI;
    const saved = await refusalOf(() => engagementService.configureStarboard(guildId, channel.id, threshold, emoji));

    if (!saved.ok) {
      await respondPrivately(interaction, saved.panel);
      return;
    }

    await respondPrivately(
      interaction,
      successPanel({
        category: "community",
        title: text.title,
        description: text.setDone(mention, saved.value.starboardThreshold, saved.value.starboardEmoji),
      }),
    );
  },
};

/** `/starboard off` : éteint le starboard (les messages déjà reposés restent). */
export const starboardOffCommand: Command = {
  definition: new SlashCommandSubcommandBuilder().setName("off").setDescription(text.offDescription).toJSON(),
  requiredRole: "admin",
  async execute(interaction, { engagementService }) {
    const guildId = guildIdOf(interaction);
    const current = await engagementService.settings(guildId);

    if (!current.starboardChannelId) {
      await respondPrivately(interaction, errorPanel({ category: "community", title: text.errorTitle, description: text.offAlready }));
      return;
    }

    await engagementService.configureStarboard(guildId, null, current.starboardThreshold, current.starboardEmoji);
    await respondPrivately(interaction, successPanel({ category: "community", title: text.title, description: text.offDone }));
  },
};
