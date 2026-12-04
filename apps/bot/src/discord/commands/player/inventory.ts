import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { buildInventoryPanel } from "@/discord/commands/player/inventory-panel.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { respond } from "@/discord/ui/replies.ts";

/** `/player inventory` : vos objets, boosts et rôles temporaires ; le menu en dessous utilise un objet. */
export const inventoryCommand: Command = {
  definition: new SlashCommandSubcommandBuilder().setName("inventory").setDescription(messages.player.inventory.description).toJSON(),
  requiredRole: "member",
  async execute(interaction, context) {
    // Privé : le menu d'usage n'appartient qu'à son auteur.
    await respond(interaction, await buildInventoryPanel(context, guildIdOf(interaction), interaction.user.id), { ephemeral: true });
  },
};
