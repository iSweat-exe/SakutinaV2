import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { messages } from "@/discord/messages.ts";
import { createPanel } from "@/discord/ui/panels.ts";
import { respondPrivately } from "@/discord/ui/replies.ts";

const text = messages.social.commands.blocked;

/** `/social blocked` : les personnes que vous avez bloquées (visible de vous seul). */
export const blockedCommand: Command = {
  definition: new SlashCommandSubcommandBuilder().setName("blocked").setDescription(text.description).toJSON(),
  requiredRole: "member",
  async execute(interaction, { socialService }) {
    const blocked = await socialService.blockedBy(interaction.user.id);

    await respondPrivately(
      interaction,
      createPanel({
        category: "social",
        title: text.title,
        description: blocked.length > 0 ? blocked.map((id) => `- <@${id}>`).join("\n") : text.none,
      }),
    );
  },
};
