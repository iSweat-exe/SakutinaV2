import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { bullets } from "@/discord/ui/blocks.ts";
import { createPanel } from "@/discord/ui/panels.ts";
import { respondPrivately } from "@/discord/ui/replies.ts";
import { TRUST_LOW_BELOW } from "@/domain/phaethon/phaethon-rules.ts";

const MAX_ROWS = 20;
const MAX_REASONS = 2;

/**
 * Les membres dont le score de fiabilité est sous le seuil (25), du moins fiable au plus fiable, avec les facteurs qui
 * pèsent le plus. Le score est recalculé par le bot toutes les 30 minutes : aucune lecture de contenu.
 */
export const watchlistCommand: Command = {
  definition: new SlashCommandSubcommandBuilder().setName("watchlist").setDescription(messages.phaethon.watchlist.description).toJSON(),
  requiredRole: "admin",
  async execute(interaction, { phaethonService }) {
    const text = messages.phaethon.watchlist;
    const rows = await phaethonService.lowTrust(guildIdOf(interaction), MAX_ROWS);
    const lines = rows.map((row) => {
      const why = [...row.factors]
        .filter((factor) => factor.points < 0)
        .sort((a, b) => a.points - b.points)
        .slice(0, MAX_REASONS)
        .map((factor) => messages.phaethon.trust.factors[factor.id])
        .join(", ");

      return text.line(`<@${row.memberId}>`, row.score, messages.phaethon.trust.profiles[row.profile], why);
    });

    await respondPrivately(
      interaction,
      createPanel({
        category: "admin",
        title: text.title(TRUST_LOW_BELOW),
        description: lines.length > 0 ? bullets(lines) : text.empty(TRUST_LOW_BELOW),
        footer: text.footer,
      }),
    );
  },
};
