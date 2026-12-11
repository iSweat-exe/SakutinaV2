import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { messages } from "@/discord/messages.ts";
import { closeTicket } from "@/discord/tools/tickets.ts";

export const ticketCloseCommand: Command = {
  definition: new SlashCommandSubcommandBuilder().setName("close").setDescription(messages.ticket.closeDescription).toJSON(),
  requiredRole: "member",
  async execute(interaction, context) {
    await closeTicket(interaction, context);
  },
};
