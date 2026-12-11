import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  SlashCommandSubcommandBuilder,
  type MessageActionRowComponentBuilder,
} from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { panelLinks } from "@/discord/tools/panel-link.ts";
import { createPanel } from "@/discord/ui/panels.ts";
import { respondPrivately } from "@/discord/ui/replies.ts";

const text = messages.config;

/** `/config start` : renvoie vers le panneau et son guide de démarrage, réservé aux administrateurs, visible d'eux seuls. */
export const configStartCommand: Command = {
  definition: new SlashCommandSubcommandBuilder().setName("start").setDescription(text.description).toJSON(),
  requiredRole: "admin",
  async execute(interaction) {
    const links = panelLinks(guildIdOf(interaction));

    await respondPrivately(
      interaction,
      createPanel({
        category: "admin",
        title: text.title,
        description: text.body(interaction.guild?.name ?? "votre serveur"),
        rows: [
          new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
            new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(text.panelButton).setURL(links.server),
            new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(text.docsButton).setURL(links.guide),
          ),
        ],
      }),
    );
  },
};
