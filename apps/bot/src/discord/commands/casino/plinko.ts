import { SlashCommandSubcommandBuilder } from "discord.js";

import { playRound } from "@/discord/casino/replay.ts";
import type { Command } from "@/discord/commands/command.ts";
import { replayedPanel, replyOnEconomyError } from "@/discord/commands/economy/shared.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { respond } from "@/discord/ui/replies.ts";
import { BET_CEILING, MIN_BET } from "@/domain/casino/casino-rules.ts";
import { RISKS, type Risk } from "@/domain/casino/plinko.ts";

/** `/casino plinko` : une bille tombe dans l'une des 9 cases ; le risque choisi décide de ce que paie chaque case (rendement de 96 à 97 %). */
export const plinkoCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("plinko")
    .setDescription(messages.casino.plinko.description)
    .addIntegerOption((option) =>
      option.setName("bet").setDescription(messages.casino.betOption).setMinValue(MIN_BET).setMaxValue(BET_CEILING).setRequired(true),
    )
    .addStringOption((option) =>
      option
        .setName("risk")
        .setDescription(messages.casino.plinko.riskOption)
        .addChoices(...RISKS.map((risk) => ({ name: messages.casino.plinko.risks[risk], value: risk })))
        .setRequired(true),
    )
    .toJSON(),
  requiredRole: "member",
  async execute(interaction, { casinoService, guildService }) {
    const guildId = guildIdOf(interaction);
    const { currencyName } = await guildService.settings(guildId);
    const risk = interaction.options.getString("risk", true) as Risk;

    await replyOnEconomyError(interaction, currencyName, async () => {
      const panel = await playRound(
        { game: "plinko", bet: interaction.options.getInteger("bet", true), risk },
        { casinoService },
        guildId,
        interaction.user.id,
        currencyName,
        interaction.id,
      );

      await (panel ? respond(interaction, panel) : respond(interaction, replayedPanel(), { ephemeral: true }));
    });
  },
};
