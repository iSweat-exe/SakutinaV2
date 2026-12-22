import { SlashCommandSubcommandBuilder } from "discord.js";

import { recordAudit } from "@/discord/audit.ts";
import type { Command } from "@/discord/commands/command.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { refreshRoleJob } from "@/discord/roles/role-job-panels.ts";
import { successPanel, warningPanel } from "@/discord/ui/panels.ts";
import { respondPrivately } from "@/discord/ui/replies.ts";

const text = messages.roles;

/** `/role cancel` : arrête l'attribution de masse en cours ; les rôles déjà donnés restent. */
export const roleCancelCommand: Command = {
  definition: new SlashCommandSubcommandBuilder().setName("cancel").setDescription(text.description.cancel).toJSON(),
  requiredRole: "admin",
  async execute(interaction, context) {
    const job = await context.roleJobService.cancel(guildIdOf(interaction));

    if (!job) {
      await respondPrivately(
        interaction,
        warningPanel({ category: "admin", title: text.nothingToCancelTitle, description: text.nothingToCancel }),
      );
      return;
    }

    await recordAudit(context, job.guildId, "roles.mass_cancelled", interaction.user.id, null, { roleId: job.roleId, added: job.added });
    await refreshRoleJob(interaction.client, job);
    await respondPrivately(interaction, successPanel({ category: "admin", title: text.cancelledTitle, description: text.cancelled }));
  },
};
