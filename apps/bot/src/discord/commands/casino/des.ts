import { SlashCommandSubcommandBuilder } from "discord.js";

import { playRound } from "@/discord/casino/replay.ts";
import type { Command } from "@/discord/commands/command.ts";
import { replayedPanel, replyOnEconomyError } from "@/discord/commands/economy/shared.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { respond } from "@/discord/ui/replies.ts";
import { BET_CEILING, MIN_BET } from "@/domain/casino/casino-rules.ts";
import { SPOTS } from "@/domain/casino/dice-table.ts";

/** `/casino des` : un pari sur un lancer de deux dés (mêmes cases et mêmes gains que la table partagée de l'Activity). */
export const desCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("des")
    .setDescription(messages.casino.des.description)
    .addIntegerOption((option) =>
      option.setName("bet").setDescription(messages.casino.betOption).setMinValue(MIN_BET).setMaxValue(BET_CEILING).setRequired(true),
    )
    .addStringOption((option) =>
      option
        .setName("spot")
        .setDescription(messages.casino.des.spotOption)
        .addChoices(
          ...SPOTS.map((spot) => ({ name: messages.casino.des.spots[spot.id as keyof typeof messages.casino.des.spots], value: spot.id })),
        )
        .setRequired(true),
    )
    .toJSON(),
  requiredRole: "member",
  async execute(interaction, { casinoService, guildService }) {
    const guildId = guildIdOf(interaction);
    const { currencyName } = await guildService.settings(guildId);
    const spot = interaction.options.getString("spot", true);

    await replyOnEconomyError(interaction, currencyName, async () => {
      const panel = await playRound(
        { game: "des", bet: interaction.options.getInteger("bet", true), spot },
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
