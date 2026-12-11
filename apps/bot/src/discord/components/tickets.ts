import type { ComponentHandler } from "@/discord/components/handler.ts";
import { closeTicket, openTicket } from "@/discord/tools/tickets.ts";

/** Boutons publics des tickets (ouvrir, fermer) : n'importe quel membre peut les presser, les règles sont vérifiées dans le handler. */
export const ticketComponents: ComponentHandler = {
  namespace: "tk",
  anyone: true,
  async handle(interaction, context, id) {
    if (!interaction.isButton()) {
      return;
    }

    if (id.action === "open") {
      await openTicket(interaction, context);
    } else if (id.action === "close") {
      await closeTicket(interaction, context);
    }
  },
};
