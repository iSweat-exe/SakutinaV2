import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { formatBar } from "@/discord/formatting.ts";
import { messages } from "@/discord/messages.ts";
import { createPanel } from "@/discord/ui/panels.ts";
import { respond } from "@/discord/ui/replies.ts";
import { progressOf } from "@/domain/community/xp.ts";

const text = messages.events.xpCommand;

/** `/me xp` : son expérience sur ce serveur, gagnée en remportant les événements aléatoires. */
export const xpCommand: Command = {
  definition: new SlashCommandSubcommandBuilder().setName("xp").setDescription(text.description).toJSON(),
  requiredRole: "member",
  async execute(interaction, { communityService }) {
    const record = await communityService.xp(guildIdOf(interaction), interaction.user.id);

    if (!record) {
      await respond(interaction, createPanel({ category: "profile", title: text.title, description: text.none }), { ephemeral: true });

      return;
    }

    const { level, into, needed } = progressOf(record.xp);

    await respond(
      interaction,
      createPanel({
        category: "profile",
        title: text.title,
        author: { name: interaction.user.displayName },
        fields: [
          { name: text.levelLabel, value: text.level(level) },
          { name: text.progressLabel, value: `${formatBar(into, needed)}\n${text.next(into, needed, level + 1)}` },
          { name: text.totalLabel, value: text.total(record.xp) },
          { name: text.rankLabel, value: text.rank(record.rank) },
        ],
      }),
      { ephemeral: true },
    );
  },
};
