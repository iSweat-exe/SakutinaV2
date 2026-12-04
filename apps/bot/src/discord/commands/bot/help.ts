import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { groups } from "@/discord/commands/index.ts";
import { messages } from "@/discord/messages.ts";
import { createPanel } from "@/discord/ui/panels.ts";
import { respondPrivately } from "@/discord/ui/replies.ts";
import { hasRole } from "@/domain/permissions/permissions.ts";

const text = messages.help;

/**
 * `/bot help` : les commandes que l'on peut utiliser ici. Sur un serveur, celles que le rôle de l'utilisateur permet ; en
 * message privé, seulement les groupes ouverts hors serveur (`directMessages`). Réponse privée.
 */
export const helpCommand: Command = {
  definition: new SlashCommandSubcommandBuilder().setName("help").setDescription(text.description).toJSON(),
  requiredRole: "member",
  async execute(interaction, _context, { role }) {
    const direct = !interaction.guildId;
    const directGroups = groups.filter((group) => group.directMessages).map((group) => group.name);
    const lines = groups.flatMap((group) => {
      if (direct && !group.directMessages) {
        return [];
      }

      const allowed = group.commands.filter((command) => hasRole(role, command.requiredRole));

      return allowed.length > 0
        ? [text.group(group.name, group.description), text.subcommands(allowed.map((command) => command.definition.name))]
        : [];
    });

    await respondPrivately(
      interaction,
      createPanel({
        category: "general",
        title: text.title,
        description: [text.intro, "", ...lines].join("\n"),
        footer: direct ? text.directNote(directGroups) : text.guildNote(directGroups),
      }),
    );
  },
};
