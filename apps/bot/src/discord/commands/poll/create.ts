import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { messages } from "@/discord/messages.ts";
import { errorPanel } from "@/discord/ui/panels.ts";
import { replyWithPoll, respondPrivately } from "@/discord/ui/replies.ts";
import { POLL_MAX_OPTIONS, normalizePollAnswers } from "@/domain/tools/poll.ts";
import { logger } from "@/shared/logger.ts";

const text = messages.poll;

const builder = new SlashCommandSubcommandBuilder()
  .setName("create")
  .setDescription(text.description)
  .addStringOption((option) => option.setName("question").setDescription(text.questionOption).setRequired(true).setMaxLength(300));

for (let index = 1; index <= POLL_MAX_OPTIONS; index += 1) {
  builder.addStringOption((option) =>
    option
      .setName(`option${index}`)
      .setDescription(text.optionOption(index))
      .setRequired(index <= 2)
      .setMaxLength(55),
  );
}

builder
  .addIntegerOption((option) => option.setName("hours").setDescription(text.hoursOption).setMinValue(1).setMaxValue(168))
  .addBooleanOption((option) => option.setName("multiple").setDescription(text.multipleOption));

/** `/poll create` : un sondage natif de Discord (votes comptés et clos par Discord, rien n'est gardé par le bot). */
export const pollCreateCommand: Command = {
  definition: builder.toJSON(),
  requiredRole: "member",
  async execute(interaction) {
    const answers = normalizePollAnswers(
      Array.from({ length: POLL_MAX_OPTIONS }, (_, index) => interaction.options.getString(`option${index + 1}`)),
    );

    if (answers === null) {
      await respondPrivately(interaction, errorPanel({ category: "community", title: text.failedTitle, description: text.duplicate }));
      return;
    }

    try {
      await replyWithPoll(interaction, {
        question: interaction.options.getString("question", true).trim(),
        answers,
        hours: interaction.options.getInteger("hours") ?? 24,
        multiple: interaction.options.getBoolean("multiple") ?? false,
      });
    } catch (error) {
      logger.warn("Could not post a poll", { guildId: interaction.guildId, error: error instanceof Error ? error.message : String(error) });
      await respondPrivately(interaction, errorPanel({ category: "community", title: text.failedTitle, description: text.failed }));
    }
  },
};
