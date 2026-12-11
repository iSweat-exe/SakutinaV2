import { SlashCommandSubcommandBuilder } from "discord.js";

import { playRound } from "@/discord/casino/replay.ts";
import type { Command } from "@/discord/commands/command.ts";
import { replayedPanel, replyOnEconomyError } from "@/discord/commands/economy/shared.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { respond } from "@/discord/ui/replies.ts";
import { BET_CEILING, MIN_BET } from "@/domain/casino/casino-rules.ts";
import { DICE_SIDES, MAX_CHANCE, MIN_CHANCE, type DiceSide } from "@/domain/casino/dice.ts";

/** `/casino dice` : un dé de 1 à 100 ; on choisit « moins » ou « plus » et sa chance, le gain suit le risque (rendement 97 %). */
export const diceCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("dice")
    .setDescription(messages.casino.dice.description)
    .addIntegerOption((option) =>
      option.setName("bet").setDescription(messages.casino.betOption).setMinValue(MIN_BET).setMaxValue(BET_CEILING).setRequired(true),
    )
    .addStringOption((option) =>
      option
        .setName("side")
        .setDescription(messages.casino.dice.sideOption)
        .addChoices(...DICE_SIDES.map((side) => ({ name: messages.casino.dice.sides[side], value: side })))
        .setRequired(true),
    )
    .addIntegerOption((option) =>
      option
        .setName("chance")
        .setDescription(messages.casino.dice.chanceOption)
        .setMinValue(MIN_CHANCE)
        .setMaxValue(MAX_CHANCE)
        .setRequired(true),
    )
    .toJSON(),
  requiredRole: "member",
  async execute(interaction, { casinoService, guildService }) {
    const guildId = guildIdOf(interaction);
    const { currencyName } = await guildService.settings(guildId);
    const side = interaction.options.getString("side", true) as DiceSide;
    const chance = interaction.options.getInteger("chance", true);

    await replyOnEconomyError(interaction, currencyName, async () => {
      const panel = await playRound(
        { game: "dice", bet: interaction.options.getInteger("bet", true), side, chance },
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
