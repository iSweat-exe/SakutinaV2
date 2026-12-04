import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { refusalPanel } from "@/discord/commands/social-refusals.ts";
import { messages } from "@/discord/messages.ts";
import { createPanel, errorPanel } from "@/discord/ui/panels.ts";
import { respondPrivately } from "@/discord/ui/replies.ts";
import { SocialError } from "@/domain/social/social-error.ts";

const text = messages.social.commands;

/** `/social block` : la personne ne peut plus vous viser (interactions, demandes en mariage). Elle n'en est pas prévenue. */
export const blockCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("block")
    .setDescription(text.block.description)
    .addUserOption((option) => option.setName("member").setDescription(text.block.userOption).setRequired(true))
    .toJSON(),
  requiredRole: "member",
  async execute(interaction, { socialService }) {
    const target = interaction.options.getUser("member", true);
    const member = `<@${target.id}>`;

    if (target.bot) {
      await respondPrivately(interaction, errorPanel({ category: "social", title: text.block.title, description: text.block.bot }));
      return;
    }

    try {
      const added = await socialService.block(interaction.user.id, target.id);

      await respondPrivately(
        interaction,
        createPanel({
          category: "social",
          title: text.block.title,
          tone: added ? "success" : undefined,
          description: added ? text.block.done(member) : text.block.already(member),
        }),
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
