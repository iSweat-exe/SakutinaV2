import type { ButtonInteraction } from "discord.js";

import { EVENT_NAMESPACE, settleWinner } from "@/discord/community/random-events.ts";
import type { ComponentHandler } from "@/discord/components/handler.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { messages } from "@/discord/messages.ts";
import { errorPanel } from "@/discord/ui/panels.ts";
import { respondPrivately, update } from "@/discord/ui/replies.ts";

const text = messages.events;

/** Un choix du quiz : une seule tentative par membre ; la bonne réponse clôt l'événement et désigne le gagnant. */
async function pick(interaction: ButtonInteraction, context: HandlerContext, args: readonly string[]): Promise<void> {
  const event = context.eventBoard.current(interaction.guildId!);

  if (!event || event.kind !== "quiz" || event.id !== args[0]) {
    await respondPrivately(interaction, errorPanel({ category: "community", title: text.tooLateTitle, description: text.tooLate }));

    return;
  }

  if (event.tried.has(interaction.user.id)) {
    await respondPrivately(interaction, errorPanel({ category: "community", title: text.quizAlreadyTitle, description: text.quizAlready }));

    return;
  }

  event.tried.add(interaction.user.id);

  if (Number(args[1]) !== event.correct) {
    await respondPrivately(interaction, errorPanel({ category: "community", title: text.quizWrongTitle, description: text.quizWrong }));

    return;
  }

  if (!context.eventBoard.close(event.guildId, event.id)) {
    await respondPrivately(interaction, errorPanel({ category: "community", title: text.tooLateTitle, description: text.tooLate }));

    return;
  }

  const answer = event.choices[event.correct] ?? "";

  await update(
    interaction,
    await settleWinner(context, event, interaction.user.id, (winner, gained) => text.wonAnswer(winner, answer, gained)),
  );
}

/**
 * « Ramasser » d'une pluie de pièces ou d'XP : ouvert à tous, le premier qui clique gagne. Clore l'événement est
 * synchrone (`EventBoard.close`) : deux clics simultanés ne désignent jamais deux gagnants.
 */
export const eventComponents: ComponentHandler = {
  namespace: EVENT_NAMESPACE,
  anyone: true,
  async handle(interaction, context, id) {
    if (!interaction.isButton() || !interaction.guildId || (id.action !== "claim" && id.action !== "pick")) {
      return;
    }

    if (id.action === "pick") {
      await pick(interaction, context, id.args);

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
