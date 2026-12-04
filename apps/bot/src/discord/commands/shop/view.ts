import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { buildShopPanel } from "@/discord/commands/shop/shop-panel.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { respond } from "@/discord/ui/replies.ts";

/** `/shop view` : le catalogue interactif, privé (ses boutons n'appartiennent qu'à son auteur). */
export const shopViewCommand: Command = {
  definition: new SlashCommandSubcommandBuilder().setName("view").setDescription(messages.shop.view.description).toJSON(),
  requiredRole: "member",
  async execute(interaction, context) {
    await respond(interaction, await buildShopPanel(context, guildIdOf(interaction), interaction.user.id, "all", 1), { ephemeral: true });
  },
};
