import { SlashCommandSubcommandBuilder } from "discord.js";

import { buildChangelogPage } from "@/discord/commands/bot/changelog-panel.ts";
import type { Command } from "@/discord/commands/command.ts";
import { messages } from "@/discord/messages.ts";
import { respondPrivately } from "@/discord/ui/replies.ts";

/** `/bot changelog` : les nouveautés de la version courante, puis des anciennes, une version par page (boutons « Plus ancienne » et « Plus récente »). */
export const changelogCommand: Command = {
  definition: new SlashCommandSubcommandBuilder().setName("changelog").setDescription(messages.changelog.description).toJSON(),
  requiredRole: "member",
  async execute(interaction) {
    await respondPrivately(interaction, buildChangelogPage(interaction.user.id, 1));
  },
};
