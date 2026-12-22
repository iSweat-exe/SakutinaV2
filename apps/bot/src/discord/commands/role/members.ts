import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { askMassRole, durationOption } from "@/discord/commands/role/shared.ts";
import { messages } from "@/discord/messages.ts";

const text = messages.roles;
const builder = new SlashCommandSubcommandBuilder()
  .setName("members")
  .setDescription(text.description.members)
  .addRoleOption((option) => option.setName("source").setDescription(text.option.source).setRequired(true))
  .addRoleOption((option) => option.setName("role").setDescription(text.option.role).setRequired(true))
  .addBooleanOption((option) => option.setName("bots").setDescription(text.option.bots));

/** `/role members` : donne un rôle à tous ceux qui ont un autre rôle. */
export const roleMembersCommand: Command = {
  definition: durationOption(builder).toJSON(),
  requiredRole: "admin",
  execute: (interaction, context) => askMassRole(interaction, context, "source"),
};
