import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { buildProposalPanel } from "@/discord/commands/marry/marry-panels.ts";
import { refusalPanel } from "@/discord/commands/social-refusals.ts";
import { socialScopeOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { errorPanel } from "@/discord/ui/panels.ts";
import { respond, respondPrivately } from "@/discord/ui/replies.ts";
import { SocialError } from "@/domain/social/social-error.ts";

/** `/marry propose` : la personne demandée accepte ou refuse avec deux boutons, dans les 5 minutes. */
export const proposeCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("propose")
    .setDescription(messages.social.marry.propose.description)
    .addUserOption((option) =>
      option.setName("member").setDescription(messages.social.marry.propose.userOption).setRequired(true),
    )
    .toJSON(),
  requiredRole: "member",
  async execute(interaction, { socialService }) {
    const scope = socialScopeOf(interaction);
    const target = interaction.options.getUser("member", true);
    const text = messages.social.marry;

    if (target.bot) {
      await respondPrivately(interaction, errorPanel({ category: "social", title: text.botTitle, description: text.bot }));
      return;
    }

    try {
      await socialService.checkProposal(scope, interaction.user.id, target.id);
    } catch (error) {
      if (error instanceof SocialError) {
        await respondPrivately(interaction, refusalPanel(error, `<@${target.id}>`));
        return;
      }

      throw error;
    }

    await interaction.deferReply();

    const gif = await socialService.gifFor(scope, "kiss");

    await respond(
      interaction,
      buildProposalPanel(interaction.user.id, target.id, gif, Math.floor(Date.now() / 1_000)),
      { mentions: [target.id] },
    );
  },
};
