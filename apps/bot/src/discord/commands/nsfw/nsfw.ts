import { SlashCommandSubcommandBuilder, type ChatInputCommandInteraction } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { createPanel, errorPanel } from "@/discord/ui/panels.ts";
import { respond, respondPrivately } from "@/discord/ui/replies.ts";
import { NSFW_CATEGORIES, type NsfwCategory } from "@/shared/nsfw-images.ts";

const text = messages.nsfw;

/** Un fil hérite de l'étiquette « limite d'âge » de son salon parent. */
function inAgeRestrictedChannel(interaction: ChatInputCommandInteraction): boolean {
  const channel = interaction.channel as { nsfw?: boolean; isThread?: () => boolean; parent?: { nsfw?: boolean } | null } | null;

  if (!channel) {
    return false;
  }

  return (channel.isThread?.() ? channel.parent?.nsfw : channel.nsfw) === true;
}

function nsfwCommand(category: NsfwCategory): Command {
  return {
    definition: new SlashCommandSubcommandBuilder().setName(category).setDescription(text.descriptions[category]).toJSON(),
    requiredRole: "member",
    async execute(interaction, { guildService, nsfwImages }) {
      const { modules } = await guildService.settings(guildIdOf(interaction));

      if (!modules.nsfw) {
        await respondPrivately(interaction, errorPanel({ category: "social", title: text.offTitle, description: text.off }));
        return;
      }

      if (!inAgeRestrictedChannel(interaction)) {
        await respondPrivately(interaction, errorPanel({ category: "social", title: text.channelTitle, description: text.channel }));
        return;
      }

      // The image comes from an external service and may take longer than Discord's 3 s limit.
      await interaction.deferReply();

      const image = await nsfwImages(category);

      if (!image) {
        await respond(interaction, errorPanel({ category: "social", title: text.unavailableTitle, description: text.unavailable }));
        return;
      }

      await respond(
        interaction,
        createPanel({ category: "social", title: text.title[category], images: [{ url: image.url }], footer: text.footer(image.source) }),
      );
    },
  };
}

export const nsfwCommands: readonly Command[] = NSFW_CATEGORIES.map(nsfwCommand);
