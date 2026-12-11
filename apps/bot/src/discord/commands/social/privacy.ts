import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { messages } from "@/discord/messages.ts";
import { createPanel } from "@/discord/ui/panels.ts";
import { respondPrivately } from "@/discord/ui/replies.ts";

const text = messages.social.commands.privacy;

/**
 * `/social privacy` : autoriser ou non les interactions envers soi. Réglage personnel et global : il vaut sur tous les
 * serveurs et en message privé. Sans option, montre l'état actuel.
 */
export const privacyCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("privacy")
    .setDescription(text.description)
    .addBooleanOption((option) => option.setName("allow").setDescription(text.allowOption).setRequired(false))
    .toJSON(),
  requiredRole: "member",
  async execute(interaction, { socialService }) {
    const allow = interaction.options.getBoolean("allow");

    if (allow === null) {
      const closed = await socialService.isOptedOut(interaction.user.id);

      await respondPrivately(
        interaction,
        createPanel({ category: "social", title: text.title, description: closed ? text.closed : text.open }),
      );
      return;
    }

    await socialService.setOptedOut(interaction.user.id, !allow);
    await respondPrivately(
      interaction,
      createPanel({ category: "social", title: text.title, tone: "success", description: allow ? text.nowOpen : text.nowClosed }),
    );
  },
};
