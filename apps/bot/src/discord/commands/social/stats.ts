import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { socialScopeOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { createPanel } from "@/discord/ui/panels.ts";
import { respond } from "@/discord/ui/replies.ts";
import { SOCIAL_ACTIONS, isDirectMessageScope } from "@/domain/social/social-types.ts";

/** `/social stats` : ce qu'un membre a reçu et fait, action par action, sur ce serveur ou dans cette conversation. */
export const socialStatsCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("stats")
    .setDescription(messages.social.commands.stats.description)
    .addUserOption((option) => option.setName("member").setDescription(messages.social.commands.stats.userOption).setRequired(false))
    .toJSON(),
  requiredRole: "member",
  async execute(interaction, { socialService }) {
    const scope = socialScopeOf(interaction);
    const user = interaction.options.getUser("member") ?? interaction.user;
    const text = messages.social.commands;
    const counts = await socialService.counts(scope, user.id);
    const member = `<@${user.id}>`;
    const lines = SOCIAL_ACTIONS.flatMap((action) => {
      const received = counts.received[action] ?? 0;
      const given = counts.given[action] ?? 0;

      return received + given > 0 ? [text.stats.line(messages.social.actionNames[action], received, given)] : [];
    });
    const total = (side: typeof counts.received) => Object.values(side).reduce((sum, value) => sum + value, 0);

    await respond(
      interaction,
      createPanel({
        category: "social",
        title: text.stats.title(isDirectMessageScope(scope) ? text.scopeDirect : text.scopeGuild),
        description:
          lines.length > 0
            ? [text.stats.header(member, total(counts.received), total(counts.given)), "", ...lines].join("\n")
            : text.stats.none(member),
      }),
      { mentions: [] },
    );
  },
};
