import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { buildListPanel } from "@/discord/professions/panels.ts";
import { respondPrivately } from "@/discord/ui/replies.ts";

export const jobListCommand: Command = {
  definition: new SlashCommandSubcommandBuilder().setName("list").setDescription(messages.job.list.description).toJSON(),
  requiredRole: "member",
  async execute(interaction, { professionService, guildService }) {
    const guildId = guildIdOf(interaction);
    const [statuses, { currencyName }] = await Promise.all([
      professionService.overview(guildId, interaction.user.id),
      guildService.settings(guildId),
    ]);

    await respondPrivately(interaction, buildListPanel(statuses, currencyName));
  },
};
