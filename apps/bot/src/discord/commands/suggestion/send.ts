import { PermissionFlagsBits, SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { formatDuration } from "@/discord/formatting.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { createPanel, errorPanel, successPanel } from "@/discord/ui/panels.ts";
import { post, respondPrivately } from "@/discord/ui/replies.ts";
import { CommunityError } from "@/domain/community/community-error.ts";
import { SUGGESTION_MAX_LENGTH, SUGGESTION_MIN_LENGTH } from "@/domain/community/community-types.ts";
import { logger } from "@/shared/logger.ts";

const text = messages.suggestion;

/** Les deux réactions de vote, dans l'ordre où le bot les pose. */
export const VOTE_UP = "\u{1F44D}";
export const VOTE_DOWN = "\u{1F44E}";

/**
 * `/suggestion send` : publie l'idée dans le salon choisi depuis le panneau, sans le nom de son auteur, avec les réactions pouce levé et pouce baissé
 * pour voter. La réponse à l'auteur est privée. Le bot garde l'auteur de son côté (délai entre deux envois, abus), jamais le texte.
 */
export const sendSuggestionCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("send")
    .setDescription(text.description)
    .addStringOption((option) =>
      option
        .setName("text")
        .setDescription(text.textOption)
        .setRequired(true)
        .setMinLength(SUGGESTION_MIN_LENGTH)
        .setMaxLength(SUGGESTION_MAX_LENGTH),
    )
    .toJSON(),
  requiredRole: "member",
  async execute(interaction, { communityService }) {
    const guildId = guildIdOf(interaction);
    const reply = (panel: ReturnType<typeof errorPanel>) => respondPrivately(interaction, panel);

    let channelId: string;

    try {
      ({ channelId } = await communityService.assertCanSuggest(guildId, interaction.user.id));
    } catch (error) {
      if (error instanceof CommunityError) {
        await reply(
          error.code === "cooldown"
            ? errorPanel({
                category: "community",
                title: text.cooldownTitle,
                description: text.cooldown(formatDuration(error.retryAfterMs)),
              })
            : errorPanel({ category: "community", title: text.offTitle, description: text.off }),
        );
        return;
      }

      throw error;
    }

    const channel =
      interaction.guild?.channels.cache.get(channelId) ?? (await interaction.guild?.channels.fetch(channelId).catch(() => null));
    const me = interaction.guild?.members.me;
    const writable =
      channel !== null &&
      channel !== undefined &&
      me !== null &&
      me !== undefined &&
      channel.isSendable() &&
      (channel.permissionsFor(me)?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages]) ?? false);

    if (!writable || !channel.isSendable()) {
      await reply(errorPanel({ category: "community", title: text.unavailableTitle, description: text.unavailable(`<#${channelId}>`) }));
      return;
    }

    const message = await post(
      channel,
      createPanel({
        category: "community",
        title: text.postTitle,
        description: interaction.options.getString("text", true),
        footer: text.postFooter,
        timestamp: true,
      }),
    );

    await communityService.recordSuggestion(guildId, interaction.user.id, channelId, message.id);
    // Sans la permission d'ajouter des réactions, la suggestion reste publiée : on peut voter à la main.
    await message
      .react(VOTE_UP)
      .then(() => message.react(VOTE_DOWN))
      .catch((error: unknown) =>
        logger.warn("Could not add the vote reactions", { guildId, error: error instanceof Error ? error.message : String(error) }),
      );

    await reply(successPanel({ category: "community", title: text.sentTitle, description: text.sent(`<#${channelId}>`) }));
  },
};
