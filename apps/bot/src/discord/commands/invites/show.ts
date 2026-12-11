import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { createPanel } from "@/discord/ui/panels.ts";
import { respond } from "@/discord/ui/replies.ts";

const text = messages.invites;

/** `/invites show` : le compteur d'invitations d'un membre (le sien par défaut). */
export const invitesShowCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("show")
    .setDescription(text.showDescription)
    .addUserOption((option) => option.setName("member").setDescription(text.memberOption))
    .toJSON(),
  requiredRole: "member",
  async execute(interaction, { inviteService }) {
    const user = interaction.options.getUser("member") ?? interaction.user;
    const guildId = guildIdOf(interaction);
    const [stats, inviterId, recent] = await Promise.all([
      inviteService.stats(guildId, user.id),
      inviteService.inviterOf(guildId, user.id),
      inviteService.invitedBy(guildId, user.id, 5),
    ]);
    const who = `<@${user.id}>`;

    await respond(
      interaction,
      createPanel({
        category: "community",
        title: text.title,
        description: stats.joined === 0 ? text.none(who) : text.summary(who, stats.joined, stats.present, stats.left),
        fields: [
          ...(stats.joined === 0
            ? []
            : [
                { name: text.present, value: String(stats.present) },
                { name: text.left, value: String(stats.left) },
                { name: text.total, value: String(stats.joined) },
                { name: text.recent, value: recent.map((row) => text.recentLine(`<@${row.memberId}>`, row.present)).join("\n") },
              ]),
          { name: text.invitedBy, value: inviterId ? `<@${inviterId}>` : text.unknownInviter },
        ],
        thumbnail: user.displayAvatarURL(),
        footer: text.footer,
      }),
    );
  },
};
