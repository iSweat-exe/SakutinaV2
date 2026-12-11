import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { createPanel } from "@/discord/ui/panels.ts";
import { respond } from "@/discord/ui/replies.ts";

const text = messages.invites;

/** `/invites top` : les dix membres qui ont fait venir le plus de monde (ceux qui sont encore là d'abord). */
export const invitesTopCommand: Command = {
  definition: new SlashCommandSubcommandBuilder().setName("top").setDescription(text.topDescription).toJSON(),
  requiredRole: "member",
  async execute(interaction, { inviteService }) {
    const top = await inviteService.top(guildIdOf(interaction), 10);

    await respond(
      interaction,
      createPanel({
        category: "community",
        title: text.topTitle,
        description:
          top.length === 0
            ? text.topEmpty
            : top.map((row, index) => text.topLine(index + 1, `<@${row.inviterId}>`, row.present, row.joined, row.left)).join("\n"),
        footer: text.footer,
      }),
    );
  },
};
