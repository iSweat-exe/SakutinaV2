import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { buildBugModal } from "@/discord/components/bug.ts";
import { messages } from "@/discord/messages.ts";

/** `/bug report` : ouvre le formulaire (fenêtre Components V2) ; l'envoi est traité par l'espace `bg`. */
export const bugReportCommand: Command = {
  definition: new SlashCommandSubcommandBuilder().setName("report").setDescription(messages.bug.report.description).toJSON(),
  requiredRole: "member",
  async execute(interaction) {
    await interaction.showModal(buildBugModal(interaction.user.id));
  },
};
