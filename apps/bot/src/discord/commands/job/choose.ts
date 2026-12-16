import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { buildUnlockConfirm } from "@/discord/professions/panels.ts";
import { professionName } from "@/discord/professions/shared.ts";
import { infoPanel } from "@/discord/ui/panels.ts";
import { respondPrivately } from "@/discord/ui/replies.ts";
import { PROFESSIONS } from "@/domain/professions/catalog.ts";

const text = messages.job;

/** `/job choose` : choisir un métier à débloquer. L'accès est payant et ne se débloque qu'après confirmation. */
export const jobChooseCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("choose")
    .setDescription(text.choose.description)
    .addStringOption((option) =>
      option
        .setName("profession")
        .setDescription(text.professionOption)
        .setRequired(true)
        .addChoices(...PROFESSIONS.map((profession) => ({ name: professionName(profession.id), value: profession.id }))),
    )
    .toJSON(),
  requiredRole: "member",
  async execute(interaction, { professionService, guildService }) {
    const guildId = guildIdOf(interaction);
    const status = (await professionService.overview(guildId, interaction.user.id)).find(
      (entry) => entry.professionId === interaction.options.getString("profession", true),
    );

    if (!status) {
      return;
    }

    if (status.unlocked) {
      await respondPrivately(
        interaction,
        infoPanel({ category: "economy", title: text.choose.title, description: text.choose.already(professionName(status.professionId)) }),
      );

      return;
    }

    const { currencyName } = await guildService.settings(guildId);

    await respondPrivately(interaction, buildUnlockConfirm(status.professionId, status.unlockPrice, interaction.user.id, currencyName));
  },
};
