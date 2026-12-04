import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { refusalPanel } from "@/discord/commands/social-refusals.ts";
import { discordTime } from "@/discord/formatting.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { createPanel } from "@/discord/ui/panels.ts";
import { respond, respondPrivately } from "@/discord/ui/replies.ts";
import { SocialError } from "@/domain/social/social-error.ts";
import { partnerOf } from "@/domain/social/social-types.ts";

/** `/marry status` : le conjoint et la date du mariage (global) d'un membre. */
export const statusCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("status")
    .setDescription(messages.social.marry.status.description)
    .addUserOption((option) =>
      option.setName("member").setDescription(messages.social.marry.status.userOption).setRequired(false),
    )
    .toJSON(),
  requiredRole: "member",
  async execute(interaction, { socialService }) {
    const guildId = guildIdOf(interaction);
    const user = interaction.options.getUser("member") ?? interaction.user;
    const text = messages.social.marry.status;

    const settings = await socialService.settings(guildId);

    if (!settings.enabled || !settings.marriageEnabled) {
      await respondPrivately(interaction, refusalPanel(new SocialError(settings.enabled ? "marriage_disabled" : "module_disabled")));
      return;
    }

    const marriage = await socialService.marriageOf(user.id);
    const member = `<@${user.id}>`;

    await respond(
      interaction,
      createPanel({
        category: "social",
        title: text.title,
        description: marriage
          ? text.married(member, `<@${partnerOf(marriage, user.id)}>`, discordTime(marriage.marriedAt, "D"))
          : text.single(member),
      }),
      { mentions: [] },
    );
  },
};
