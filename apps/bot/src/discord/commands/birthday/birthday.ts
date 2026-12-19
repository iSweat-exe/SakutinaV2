import { ChannelType, SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { botCanPost } from "@/discord/engagement/permissions.ts";
import { refusalOf } from "@/discord/engagement/refusals.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { createPanel, errorPanel, successPanel } from "@/discord/ui/panels.ts";
import { respond, respondPrivately } from "@/discord/ui/replies.ts";

const text = messages.engagement.birthday;

/** « 14 juillet » : le mois en toutes lettres, sans année. */
export function formatBirthday(month: number, day: number): string {
  return `${day === 1 ? "1er" : day} ${text.months[month - 1] ?? ""}`;
}

/** `/birthday set` : enregistre son propre anniversaire (jamais celui de quelqu'un d'autre). */
export const birthdaySetCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("set")
    .setDescription(text.setDescription)
    .addIntegerOption((option) => option.setName("month").setDescription(text.monthOption).setMinValue(1).setMaxValue(12).setRequired(true))
    .addIntegerOption((option) => option.setName("day").setDescription(text.dayOption).setMinValue(1).setMaxValue(31).setRequired(true))
    .addIntegerOption((option) => option.setName("year").setDescription(text.yearOption).setMinValue(1900).setMaxValue(2100))
    .toJSON(),
  requiredRole: "member",
  async execute(interaction, { engagementService }) {
    const guildId = guildIdOf(interaction);
    const month = interaction.options.getInteger("month", true);
    const day = interaction.options.getInteger("day", true);
    const year = interaction.options.getInteger("year");
    const saved = await refusalOf(() => engagementService.setBirthday(guildId, interaction.user.id, month, day, year));

    if (!saved.ok) {
      await respondPrivately(interaction, saved.panel);
      return;
    }

    await respondPrivately(
      interaction,
      successPanel({ category: "community", title: text.title, description: text.setDone(formatBirthday(month, day)) }),
    );
  },
};

/** `/birthday remove` : efface son propre anniversaire. */
export const birthdayRemoveCommand: Command = {
  definition: new SlashCommandSubcommandBuilder().setName("remove").setDescription(text.removeDescription).toJSON(),
  requiredRole: "member",
  async execute(interaction, { engagementService }) {
    const removed = await engagementService.removeBirthday(guildIdOf(interaction), interaction.user.id);

    await respondPrivately(
      interaction,
      removed
        ? successPanel({ category: "community", title: text.title, description: text.removeDone })
        : errorPanel({ category: "community", title: text.errorTitle, description: text.removeMissing }),
    );
  },
};

/** `/birthday view` : l'anniversaire d'un membre (le vôtre par défaut) et les dix prochains du serveur. */
export const birthdayViewCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("view")
    .setDescription(text.viewDescription)
    .addUserOption((option) => option.setName("member").setDescription(text.memberOption))
    .toJSON(),
  requiredRole: "member",
  async execute(interaction, { engagementService }) {
    const guildId = guildIdOf(interaction);
    const user = interaction.options.getUser("member") ?? interaction.user;
    const own = await engagementService.birthdayOf(guildId, user.id);
    const mention = `<@${user.id}>`;
    const upcoming = await engagementService.upcomingBirthdays(guildId, 10);

    await respond(
      interaction,
      createPanel({
        category: "community",
        title: text.title,
        description: own ? text.memberHas(mention, formatBirthday(own.month, own.day)) : text.memberNone(mention),
        fields: [
          {
            name: text.upcomingTitle,
            value:
              upcoming.length === 0
                ? text.upcomingNone
                : upcoming
                    .map((entry) => text.upcomingLine(`<@${entry.memberId}>`, formatBirthday(entry.month, entry.day), entry.inDays))
                    .join("\n"),
          },
        ],
      }),
      { mentions: [] },
    );
  },
};

/** `/birthday config` : le salon des annonces (vide : éteintes) et le rôle donné pendant la journée. */
export const birthdayConfigCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("config")
    .setDescription(text.configDescription)
    .addChannelOption((option) =>
      option.setName("channel").setDescription(text.channelOption).addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
    )
    .addRoleOption((option) => option.setName("role").setDescription(text.roleOption))
    .toJSON(),
  requiredRole: "admin",
  async execute(interaction, { engagementService }) {
    const guildId = guildIdOf(interaction);
    const channel = interaction.options.getChannel("channel");
    const role = interaction.options.getRole("role");

    if (!channel) {
      await engagementService.configureBirthdays(guildId, null, null);
      await respondPrivately(interaction, successPanel({ category: "community", title: text.title, description: text.configOff }));
      return;
    }

    const mention = `<#${channel.id}>`;

    if (!botCanPost(interaction.guild, channel.id)) {
      await respondPrivately(
        interaction,
        errorPanel({ category: "community", title: text.errorTitle, description: text.missingPermission(mention) }),
      );
      return;
    }

    const roleMention = role ? `<@&${role.id}>` : null;
    const me = interaction.guild?.members.me;
    const guildRole = role ? interaction.guild?.roles.cache.get(role.id) : undefined;

    if (guildRole && (!me || !guildRole.editable)) {
      await respondPrivately(
        interaction,
        errorPanel({ category: "community", title: text.errorTitle, description: text.roleTooHigh(roleMention ?? "") }),
      );
      return;
    }

    await engagementService.configureBirthdays(guildId, channel.id, role?.id ?? null);
    await respondPrivately(
      interaction,
      successPanel({ category: "community", title: text.title, description: text.configDone(mention, roleMention) }),
    );
  },
};
