import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { refusalPanel } from "@/discord/commands/social-refusals.ts";
import { messages } from "@/discord/messages.ts";
import { createPanel } from "@/discord/ui/panels.ts";
import { respond, respondPrivately } from "@/discord/ui/replies.ts";
import { SocialError } from "@/domain/social/social-error.ts";
import { partnerOf } from "@/domain/social/social-types.ts";

/**
 * `/marry divorce` : seuls les deux époux peuvent dissoudre leur mariage, depuis n'importe quel serveur. Possible même si le
 * serveur a fermé le mariage : on ne retient personne.
 */
export const divorceCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("divorce")
    .setDescription(messages.social.marry.divorce.description)
    .toJSON(),
  requiredRole: "member",
  async execute(interaction, { socialService }) {
    const text = messages.social.marry.divorce;

    try {
      const marriage = await socialService.divorce(interaction.user.id);

      await respond(
        interaction,
        createPanel({
          category: "social",
          title: text.title,
          description: text.text(`<@${interaction.user.id}>`, `<@${partnerOf(marriage, interaction.user.id)}>`),
        }),
        { mentions: [partnerOf(marriage, interaction.user.id)] },
      );
    } catch (error) {
      if (error instanceof SocialError) {
        await respondPrivately(interaction, refusalPanel(error));
        return;
      }

      throw error;
    }
  },
};
