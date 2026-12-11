import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { discordTime } from "@/discord/formatting.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { describeRewards } from "@/discord/progress/notices.ts";
import { createPanel } from "@/discord/ui/panels.ts";
import { respondPrivately } from "@/discord/ui/replies.ts";
import { JOBS, JOB_LEVELS, jobReward } from "@/domain/progress/jobs.ts";

const text = messages.progress.jobs;
const jobName = (id: string) => messages.progress.jobTexts[id as keyof typeof messages.progress.jobTexts]?.name ?? id;

/** `/me job` : ses métiers, leur niveau et ce que demande le suivant ; avec `choose`, change le métier exercé. */
export const jobCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("job")
    .setDescription(text.description)
    .addStringOption((option) =>
      option
        .setName("choose")
        .setDescription(text.optionChoose)
        .addChoices(...JOBS.map((job) => ({ name: jobName(job.id), value: job.id }))),
    )
    .toJSON(),
  requiredRole: "member",
  async execute(interaction, context) {
    const guildId = guildIdOf(interaction);
    const chosen = interaction.options.getString("choose");
    let note: string | null = null;

    if (chosen) {
      const result = await context.progressService.chooseJob(guildId, interaction.user.id, chosen);

      note = result.ok
        ? text.chosen(jobName(result.jobId))
        : result.reason === "disabled"
          ? text.off
          : result.reason === "same"
            ? text.same
            : result.reason === "wait"
              ? text.wait(discordTime(result.canSwitchAt!, "R"))
              : text.unknown;
    }

    const [board, { currencyName }] = await Promise.all([
      context.progressService.jobBoard(guildId, interaction.user.id),
      context.guildService.settings(guildId),
    ]);

    if (!board.enabled) {
      await respondPrivately(interaction, createPanel({ category: "profile", title: text.title, description: text.off }));

      return;
    }

    const active = board.jobs.find((job) => job.active);
    const lines = board.jobs.map((job) => {
      const texts = messages.progress.jobTexts[job.def.id as keyof typeof messages.progress.jobTexts];
      const unit = text.units[job.def.metric] ?? job.def.metric;
      const status = job.level >= JOB_LEVELS ? text.master : text.level(job.level, JOB_LEVELS);
      const next =
        job.target === null
          ? null
          : `${text.next(job.progress, job.target, unit)} · ${describeRewards(jobReward(job.level + 1).xp, jobReward(job.level + 1).coins, currencyName)}`;

      return [`**${texts?.name ?? job.def.id}**${job.active ? " (actuel)" : ""} · ${status}`, texts?.description ?? "", next]
        .filter(Boolean)
        .join("\n");
    });

    await respondPrivately(
      interaction,
      createPanel({
        category: "profile",
        title: text.title,
        description: [
          note,
          active ? text.active(jobName(active.def.id)) : text.none,
          board.canSwitchAt ? text.switchWait(discordTime(board.canSwitchAt, "R")) : null,
          lines.join("\n\n"),
        ]
          .filter(Boolean)
          .join("\n\n"),
      }),
    );
  },
};
