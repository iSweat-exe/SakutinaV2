import { SlashCommandSubcommandBuilder } from "discord.js";

import { buildAchievementsPanel } from "@/discord/commands/tracking/achievements-panel.ts";
import type { Command } from "@/discord/commands/command.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { respondPrivately } from "@/discord/ui/replies.ts";

/** `/me achievements` : tous les succès, son avancement et la part du serveur qui les a (pages « Précédent » / « Suivant »). */
export const achievementsCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("achievements")
    .setDescription(messages.progress.achievements.description)
    .toJSON(),
  requiredRole: "member",
  async execute(interaction, context) {
    await respondPrivately(interaction, await buildAchievementsPanel(context, guildIdOf(interaction), interaction.user.id, 1));
  },
};
