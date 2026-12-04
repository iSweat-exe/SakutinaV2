import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { refusalPanel } from "@/discord/commands/social-refusals.ts";
import { discordTime } from "@/discord/formatting.ts";
import { socialScopeOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { createPanel } from "@/discord/ui/panels.ts";
import { respond, respondPrivately } from "@/discord/ui/replies.ts";
import { SocialError } from "@/domain/social/social-error.ts";
import { nextAnniversary } from "@/domain/social/anniversary.ts";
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
    const scope = socialScopeOf(interaction);
    const user = interaction.options.getUser("member") ?? interaction.user;
    const text = messages.social.marry.status;

    try {
      await socialService.assertMarriageOpen(scope);
    } catch (error) {
      if (error instanceof SocialError) {
        await respondPrivately(interaction, refusalPanel(error));
        return;
      }

      throw error;
    }

    const marriage = await socialService.marriageOf(user.id);
    const member = `<@${user.id}>`;

    await respond(
      interaction,
      createPanel({
        category: "social",
        title: text.title,
        description: marriage
          ? [
              text.married(member, `<@${partnerOf(marriage, user.id)}>`, discordTime(marriage.marriedAt, "D")),
              (({ date, years }) => text.anniversary(discordTime(date, "D"), years))(nextAnniversary(marriage.marriedAt, new Date())),
            ].join("\n")
          : text.single(member),
      }),
      { mentions: [] },
    );
  },
};
