import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { messages } from "@/discord/messages.ts";
import { createPanel } from "@/discord/ui/panels.ts";
import { respondPrivately } from "@/discord/ui/replies.ts";

const text = messages.social.commands;

/** `/social unblock` : la personne peut de nouveau vous viser. */
export const unblockCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("unblock")
    .setDescription(text.unblock.description)
    .addUserOption((option) => option.setName("member").setDescription(text.unblock.userOption).setRequired(true))
    .toJSON(),
  requiredRole: "member",
  async execute(interaction, { socialService }) {
    const target = interaction.options.getUser("member", true);
    const member = `<@${target.id}>`;
    const removed = await socialService.unblock(interaction.user.id, target.id);

    await respondPrivately(
      interaction,
      createPanel({
        category: "social",
        title: text.block.title,
        tone: removed ? "success" : undefined,
        description: removed ? text.unblock.done(member) : text.unblock.notBlocked(member),
      }),
    );
  },
};
