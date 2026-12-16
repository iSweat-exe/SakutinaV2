import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { buildMarketPanel } from "@/discord/professions/panels.ts";
import { respondPrivately } from "@/discord/ui/replies.ts";

export const jobMarketCommand: Command = {
  definition: new SlashCommandSubcommandBuilder().setName("market").setDescription(messages.job.market.description).toJSON(),
  requiredRole: "member",
  async execute(interaction, { professionService, guildService }) {
    const guildId = guildIdOf(interaction);
    const [market, { currencyName }] = await Promise.all([professionService.market(guildId), guildService.settings(guildId)]);

    await respondPrivately(interaction, buildMarketPanel(market, currencyName));
  },
};
