import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { renderEmbed } from "@/discord/embeds/render-embed.ts";
import { messages } from "@/discord/messages.ts";
import { createPanel, warningPanel } from "@/discord/ui/panels.ts";
import { respond, respondPrivately } from "@/discord/ui/replies.ts";

/**
 * Carte de profil dessinée par le moteur d'images à partir du design `profile-card` (`assets/embeds/`, modifiable dans
 * `/dev/embeds`). Seul le demandeur voit sa propre carte : l'activité d'un membre reste réservée aux administrateurs
 * (`/phaethon activity`).
 */
export const cardCommand: Command = {
  definition: new SlashCommandSubcommandBuilder().setName("card").setDescription(messages.card.description).toJSON(),
  requiredRole: "member",
  async execute(interaction, context) {
    if (!context.sceneRenderer) {
      await respondPrivately(
        interaction,
        warningPanel({
          category: "profile",
          title: messages.card.unavailableTitle,
          description: messages.card.unavailable,
        }),
      );
      return;
    }

    // Avatar, polices et rendu peuvent dépasser les 3 s de réponse initiale de Discord.
    await interaction.deferReply();

    const member = interaction.inCachedGuild() ? interaction.member : await interaction.guild?.members.fetch(interaction.user.id);
    const embed = member ? await renderEmbed(context, "profile-card", { member }) : null;

    if (!embed) {
      await respond(
        interaction,
        warningPanel({ category: "profile", title: messages.card.unavailableTitle, description: messages.card.unavailable }),
      );
      return;
    }

    await respond(
      interaction,
      createPanel({
        category: "profile",
        title: messages.card.title,
        images: [{ url: embed.url, description: messages.card.title }],
        timestamp: true,
      }),
      { files: [embed.file] },
    );
  },
};
