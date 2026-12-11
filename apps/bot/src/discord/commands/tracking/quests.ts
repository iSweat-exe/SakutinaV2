import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { describeRewards } from "@/discord/progress/notices.ts";
import { createPanel } from "@/discord/ui/panels.ts";
import { respondPrivately } from "@/discord/ui/replies.ts";
import type { QuestView } from "@/domain/progress/progress-service.ts";

const text = messages.progress.quests;

/** `/me quests` : les 3 quêtes du jour, les 3 de la semaine et la quête de la communauté. */
export const questsCommand: Command = {
  definition: new SlashCommandSubcommandBuilder().setName("quests").setDescription(text.description).toJSON(),
  requiredRole: "member",
  async execute(interaction, context) {
    const guildId = guildIdOf(interaction);
    const [board, { currencyName }] = await Promise.all([
      context.progressService.questBoard(guildId, interaction.user.id),
      context.guildService.settings(guildId),
    ]);

    if (!board.enabled) {
      await respondPrivately(interaction, createPanel({ category: "profile", title: text.title, description: text.off }));

      return;
    }

    const line = (view: QuestView) => {
      const texts = messages.progress.questTexts[view.def.id as keyof typeof messages.progress.questTexts];
      const state = view.doneAt ? text.finished : text.progress(view.progress, view.goal);

      return `**${texts?.name ?? view.def.id}** · ${state}\n${texts?.description ?? ""}\n${text.reward(describeRewards(view.def.xp, view.def.coins, currencyName))}`;
    };
    const blocks = [
      `**${text.daily(messages.progress.quests.dailyReset)}**\n${board.daily.map(line).join("\n\n")}`,
      `**${text.weekly(messages.progress.quests.weeklyReset)}**\n${board.weekly.map(line).join("\n\n")}`,
    ];

    if (board.community) {
      const texts = messages.progress.questTexts[board.community.def.id as keyof typeof messages.progress.questTexts];
      const row = board.community.row;

      blocks.push(
        `**${text.community}**\n**${texts?.name ?? row.questId}**\n${texts?.description ?? ""}\n${row.doneAt ? text.communityDone : text.communityProgress(row.progress, row.goal, board.community.mine)}`,
      );
    }

    await respondPrivately(interaction, createPanel({ category: "profile", title: text.title, description: blocks.join("\n\n") }));
  },
};
