import { buildAchievementsPanel } from "@/discord/commands/tracking/achievements-panel.ts";
import type { ComponentHandler } from "@/discord/components/handler.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { update } from "@/discord/ui/replies.ts";

export const achievementsComponents: ComponentHandler = {
  namespace: "ach",
  async handle(interaction, context, id) {
    if (!interaction.isButton()) {
      return;
    }

    const page = Number(id.args[0]);

    if (!Number.isInteger(page) || page < 1) {
      return;
    }

    // Les succès affichés sont toujours ceux du propriétaire du message, jamais d'un identifiant extérieur.
    await update(interaction, await buildAchievementsPanel(context, guildIdOf(interaction), id.ownerId, page));
  },
};
