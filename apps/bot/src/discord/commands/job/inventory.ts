import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { buildInventoryPanel } from "@/discord/professions/panels.ts";
import { respondPrivately } from "@/discord/ui/replies.ts";

export const jobInventoryCommand: Command = {
  definition: new SlashCommandSubcommandBuilder().setName("inventory").setDescription(messages.job.inventory.description).toJSON(),
  requiredRole: "member",
  async execute(interaction, context) {
    await respondPrivately(interaction, await buildInventoryPanel(context, guildIdOf(interaction), interaction.user.id));
  },
};
