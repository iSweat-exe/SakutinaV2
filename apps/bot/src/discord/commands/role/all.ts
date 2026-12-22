import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { askMassRole, durationOption } from "@/discord/commands/role/shared.ts";
import { messages } from "@/discord/messages.ts";

const text = messages.roles;
const builder = new SlashCommandSubcommandBuilder()
  .setName("all")
  .setDescription(text.description.all)
  .addRoleOption((option) => option.setName("role").setDescription(text.option.role).setRequired(true))
  .addBooleanOption((option) => option.setName("bots").setDescription(text.option.bots));

/** `/role all` : donne un rôle à tous les membres, après confirmation, en arrière-plan. */
export const roleAllCommand: Command = {
  definition: durationOption(builder).toJSON(),
  requiredRole: "admin",
  execute: (interaction, context) => askMassRole(interaction, context, null),
};
