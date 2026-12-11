import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { buildConfigGuide } from "@/discord/tools/config-guide.ts";
import { respondPrivately } from "@/discord/ui/replies.ts";

/** `/config start` : le guide d'installation, réservé aux administrateurs, visible d'eux seuls. */
export const configStartCommand: Command = {
  definition: new SlashCommandSubcommandBuilder().setName("start").setDescription(messages.config.description).toJSON(),
  requiredRole: "admin",
  async execute(interaction, context) {
    await respondPrivately(interaction, await buildConfigGuide(context, guildIdOf(interaction), interaction.user.id));
  },
};
