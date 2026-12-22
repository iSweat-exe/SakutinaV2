import { SlashCommandSubcommandBuilder } from "discord.js";

import { recordAudit } from "@/discord/audit.ts";
import type { Command } from "@/discord/commands/command.ts";
import { durationOption, invalidDuration, readDuration, readRole, refusal } from "@/discord/commands/role/shared.ts";
import { discordTime } from "@/discord/formatting.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { roleRefusal } from "@/discord/roles/role-safety.ts";
import { errorPanel, successPanel, warningPanel } from "@/discord/ui/panels.ts";
import { respondPrivately } from "@/discord/ui/replies.ts";

const text = messages.roles;
const builder = new SlashCommandSubcommandBuilder()
  .setName("give")
  .setDescription(text.description.give)
  .addUserOption((option) => option.setName("member").setDescription(text.option.member).setRequired(true))
  .addRoleOption((option) => option.setName("role").setDescription(text.option.role).setRequired(true));

/** `/role give` : un rôle à un membre, pour un temps (retiré seul) ou pour de bon. */
export const roleGiveCommand: Command = {
  definition: durationOption(builder).toJSON(),
  requiredRole: "admin",
  async execute(interaction, context) {
    const target = await readRole(interaction, "role");
    const user = interaction.options.getUser("member", true);
    const duration = readDuration(interaction);

    if (!target) {
      return;
    }

    const refused = roleRefusal(target.role, target.caller);

    if (refused) {
      await respondPrivately(interaction, refusal(text.refusals[refused]));
      return;
    }

    if (duration === "invalid") {
      await respondPrivately(interaction, invalidDuration());
      return;
    }

    const result = await context.roleGrantService.grant({
      guildId: guildIdOf(interaction),
      memberId: user.id,
      roleId: target.role.id,
      durationSeconds: duration,
      source: "command",
      reason: text.reason.command(interaction.user.username),
    });
    const member = `<@${user.id}>`;
    const role = `<@&${target.role.id}>`;

    if (result.status === "gone") {
      await respondPrivately(interaction, errorPanel({ category: "admin", title: text.given.goneTitle, description: text.given.gone }));
    } else if (result.status === "failed") {
      await respondPrivately(interaction, errorPanel({ category: "admin", title: text.given.failedTitle, description: text.given.failed }));
    } else if (result.status === "already_permanent") {
      await respondPrivately(
        interaction,
        warningPanel({ category: "admin", title: text.given.alreadyTitle, description: text.given.already(member, role) }),
      );
    } else {
      await recordAudit(context, guildIdOf(interaction), "roles.given", interaction.user.id, user.id, {
        roleId: target.role.id,
        durationSeconds: duration,
      });
      await respondPrivately(
        interaction,
        successPanel({
          category: "admin",
          title: text.given.title,
          description: result.expiresAt
            ? text.given.temporary(member, role, discordTime(result.expiresAt, "f"))
            : text.given.permanent(member, role),
        }),
      );
    }
  },
};
