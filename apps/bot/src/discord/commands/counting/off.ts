import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { createPanel, successPanel } from "@/discord/ui/panels.ts";
import { respondPrivately } from "@/discord/ui/replies.ts";

const text = messages.counting;

/** `/counting off` : éteint le compteur infini du serveur. */
export const countingOffCommand: Command = {
  definition: new SlashCommandSubcommandBuilder().setName("off").setDescription(text.offDescription).toJSON(),
  requiredRole: "admin",
  async execute(interaction, { communityService }) {
    const guildId = guildIdOf(interaction);
    const { counting } = await communityService.settings(guildId);

    if (!counting.channelId) {
      await respondPrivately(interaction, createPanel({ category: "community", title: text.title, description: text.offAlready }));
      return;
    }

    await communityService.setCountingChannel(guildId, null);
    await respondPrivately(interaction, successPanel({ category: "community", title: text.title, description: text.offDone }));
  },
};
