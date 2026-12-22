import { SlashCommandSubcommandBuilder } from "discord.js";

import { recordAudit } from "@/discord/audit.ts";
import type { Command } from "@/discord/commands/command.ts";
import { done, refusalPanel } from "@/discord/commands/moderation/shared.ts";
import { discordTime, plain } from "@/discord/formatting.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { createPanel, errorPanel } from "@/discord/ui/panels.ts";
import { respondPrivately } from "@/discord/ui/replies.ts";
import { MAX_SCHEDULED_SANCTIONS } from "@/domain/moderation/moderation-rules.ts";
import { hasRole } from "@/domain/permissions/permissions.ts";

const text = messages.moderation;
const SHOWN = 10;
const REASON_SHOWN = 80;

/** Les sanctions programmées du serveur, et l'annulation de l'une d'elles. */
export const scheduledCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("scheduled")
    .setDescription(text.scheduled.description)
    .addIntegerOption((option) => option.setName("cancel").setDescription(text.scheduled.cancelOption).setMinValue(1))
    .toJSON(),
  requiredRole: "moderator",
  async execute(interaction, context, invoker) {
    const guildId = guildIdOf(interaction);
    const waiting = await context.sanctionService.scheduledOf(guildId, MAX_SCHEDULED_SANCTIONS);
    const id = interaction.options.getInteger("cancel");

    if (id === null) {
      const shown = waiting.slice(0, SHOWN);

      await respondPrivately(
        interaction,
        createPanel({
          category: "admin",
          title: text.scheduled.title,
          description: shown.length
            ? shown
                .map((item) =>
                  text.scheduled.line(
                    item.id,
                    text.scheduled.kinds[item.kind],
                    `<@${item.memberId}>`,
                    discordTime(item.startsAt, "f"),
                    item.endsAt ? discordTime(item.endsAt, "f") : "—",
                    plain(item.reason, REASON_SHOWN),
                  ),
                )
                .join("\n")
            : text.scheduled.empty,
          footer: text.scheduled.total(waiting.length, shown.length),
        }),
      );
      return;
    }

    const found = waiting.find((item) => item.id === id);

    if (found?.kind === "ban" && !hasRole(invoker.role, "admin")) {
      await respondPrivately(interaction, refusalPanel(text.scheduled.adminOnly));
      return;
    }

    const cancelled = found ? await context.sanctionService.cancelScheduled(guildId, id) : null;

    if (!cancelled) {
      await respondPrivately(
        interaction,
        errorPanel({ category: "admin", title: text.scheduled.missingTitle, description: text.scheduled.missing }),
      );
      return;
    }

    await recordAudit(context, guildId, "sanction.cancelled", interaction.user.id, cancelled.memberId, {
      kind: cancelled.kind,
      result: "ok",
    });
    await respondPrivately(interaction, done(text.scheduled.cancelledTitle, text.scheduled.cancelled(id)));
  },
};
