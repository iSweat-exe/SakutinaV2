import { EVENT_NAMESPACE, settleWinner } from "@/discord/community/random-events.ts";
import type { ComponentHandler } from "@/discord/components/handler.ts";
import { messages } from "@/discord/messages.ts";
import { errorPanel } from "@/discord/ui/panels.ts";
import { respondPrivately, update } from "@/discord/ui/replies.ts";

const text = messages.events;

/**
 * « Ramasser » d'une pluie de pièces ou d'XP : ouvert à tous, le premier qui clique gagne. Clore l'événement est
 * synchrone (`EventBoard.close`) : deux clics simultanés ne désignent jamais deux gagnants.
 */
export const eventComponents: ComponentHandler = {
  namespace: EVENT_NAMESPACE,
  anyone: true,
  async handle(interaction, context, id) {
    if (!interaction.isButton() || !interaction.guildId || id.action !== "claim") {
      return;
    }

    const event = context.eventBoard.current(interaction.guildId);
    const claimable = event && event.id === id.args[0] && (event.kind === "money_drop" || event.kind === "xp_drop");

    if (!claimable || !context.eventBoard.close(event.guildId, event.id)) {
      await respondPrivately(interaction, errorPanel({ category: "community", title: text.tooLateTitle, description: text.tooLate }));

      return;
    }

    await update(interaction, await settleWinner(context, event, interaction.user.id, text.won));
  },
};
