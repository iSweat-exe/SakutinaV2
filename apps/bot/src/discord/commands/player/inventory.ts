import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { buildInventoryPanel } from "@/discord/commands/player/inventory-panel.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { errorPanel } from "@/discord/ui/panels.ts";
import { respond, respondPrivately } from "@/discord/ui/replies.ts";
import { hasRole } from "@/domain/permissions/permissions.ts";

/**
 * `/player inventory` : vos objets, boosts et rôles temporaires ; le menu en dessous utilise un objet. Un administrateur peut
 * aussi regarder l'inventaire d'un autre membre (`member`) : en lecture seule, sans menu, visible de lui seul.
 */
export const inventoryCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("inventory")
    .setDescription(messages.player.inventory.description)
    .addUserOption((option) => option.setName("member").setDescription(messages.player.inventory.memberOption).setRequired(false))
    .toJSON(),
  requiredRole: "member",
  async execute(interaction, context, { role }) {
    const target = interaction.options.getUser("member");
    const other = target !== null && target.id !== interaction.user.id;

    if (other && !hasRole(role, "admin")) {
      await respondPrivately(
        interaction,
        errorPanel({ category: "economy", title: messages.errors.adminOnlyTitle, description: messages.errors.adminOnly }),
      );
      return;
    }

    // Privé : le menu d'usage n'appartient qu'à son auteur, et l'inventaire d'un autre ne regarde que l'administrateur.
    await respond(interaction, await buildInventoryPanel(context, guildIdOf(interaction), other ? target.id : interaction.user.id, other), {
      ephemeral: true,
    });
  },
};
