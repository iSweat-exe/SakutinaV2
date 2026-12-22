import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { discordTime, formatNumber } from "@/discord/formatting.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { infoPanel } from "@/discord/ui/panels.ts";
import { respondPrivately } from "@/discord/ui/replies.ts";

const text = messages.roles;
const SHOWN = 15;

/** `/role list` : l'attribution en cours et les prochains rôles temporaires à retirer. */
export const roleListCommand: Command = {
  definition: new SlashCommandSubcommandBuilder().setName("list").setDescription(text.description.list).toJSON(),
  requiredRole: "admin",
  async execute(interaction, { roleJobService, roleGrantService }) {
    const guildId = guildIdOf(interaction);
    const [job, { total, grants }] = await Promise.all([roleJobService.running(guildId), roleGrantService.pending(guildId, SHOWN)]);
    const lines = grants.map((grant) => text.list.line(`<@&${grant.roleId}>`, `<@${grant.memberId}>`, discordTime(grant.expiresAt, "R")));

    if (total > grants.length) {
      lines.push(text.list.more(formatNumber(total - grants.length)));
    }

    await respondPrivately(
      interaction,
      infoPanel({
        category: "admin",
        title: text.list.title,
        description: [
          job
            ? text.list.running(`<@&${job.roleId}>`, formatNumber(job.processed), formatNumber(Math.max(job.total, job.processed)))
            : null,
          lines.length > 0 ? lines.join("\n") : text.list.empty,
        ]
          .filter(Boolean)
          .join("\n\n"),
      }),
    );
  },
};
