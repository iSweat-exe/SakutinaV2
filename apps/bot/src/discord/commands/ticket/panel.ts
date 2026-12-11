import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { messages } from "@/discord/messages.ts";
import { postTicketPanel } from "@/discord/tools/tickets.ts";

export const ticketPanelCommand: Command = {
  definition: new SlashCommandSubcommandBuilder().setName("panel").setDescription(messages.ticket.panelDescription).toJSON(),
  requiredRole: "admin",
  async execute(interaction, context) {
    await postTicketPanel(interaction, context);
  },
};
