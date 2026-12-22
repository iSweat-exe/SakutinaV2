import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { auditReason, done, sanction } from "@/discord/commands/moderation/shared.ts";
import { addTemporaryOptions, readTemporary, scheduleSanction } from "@/discord/commands/moderation/temporary.ts";
import { discordTime } from "@/discord/formatting.ts";
import { messages } from "@/discord/messages.ts";
import { MAX_TEMP_BAN_MS } from "@/domain/moderation/moderation-rules.ts";

const text = messages.moderation;
const DAY_SECONDS = 86_400;

/** Bannit pour une durée, maintenant ou plus tard ; le bot lève le bannissement à l'échéance. */
export const tempbanCommand: Command = {
  definition: addTemporaryOptions(
    new SlashCommandSubcommandBuilder().setName("tempban").setDescription(text.tempban.description),
    text.tempban.durationOption,
  )
    .addIntegerOption((option) => option.setName("delete_days").setDescription(text.ban.deleteDaysOption).setMinValue(0).setMaxValue(7))
    .toJSON(),
  requiredRole: "admin",
  async execute(interaction, context, invoker) {
    const request = await readTemporary(interaction, MAX_TEMP_BAN_MS, text.tempban.durationOption);

    if (!request) {
      return;
    }

    const { user, reason, duration, delay } = request;
    const deleteDays = interaction.options.getInteger("delete_days") ?? 0;

    if (delay !== null) {
      await scheduleSanction(interaction, context, invoker, {
        ...request,
        kind: "ban",
        delay,
        deleteDays,
        botCan: (member) => member.bannable,
      });
      return;
    }

    const endsAt = new Date(Date.now() + duration);
    const until = discordTime(endsAt, "f");

    await sanction(interaction, context, invoker, {
      action: "moderation.ban",
      user,
      reason,
      requireMember: false,
      botCan: (member) => member.bannable,
      perform: async () => {
        await interaction.guild?.members.ban(user, {
          reason: auditReason(interaction, reason),
          deleteMessageSeconds: deleteDays * DAY_SECONDS,
        });
      },
      success: () => done(text.tempban.title, text.tempban.text(`<@${user.id}>`, until)),
      notify: { title: text.ban.dmTitle, extra: `→ ${until}`, beforeAction: true },
      metadata: { deleteDays, durationMinutes: Math.round(duration / 60_000) },
      endsAt,
    });
  },
};
