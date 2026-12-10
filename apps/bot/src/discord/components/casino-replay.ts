import { decodeRound, playRound } from "@/discord/casino/replay.ts";
import { replyOnEconomyError, replayedPanel } from "@/discord/commands/economy/shared.ts";
import type { ComponentHandler } from "@/discord/components/handler.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { respondPrivately, update } from "@/discord/ui/replies.ts";

/** « Rejouer » : refait la même partie (même mise, même choix) et modifie le message au lieu d'en poster un autre. */
export const casinoReplayComponents: ComponentHandler = {
  namespace: "cr",
  async handle(interaction, context, id) {
    const round = decodeRound(id.args);

    if (!interaction.isButton() || id.action !== "again" || !round) return;

    const guildId = guildIdOf(interaction);
    const { currencyName } = await context.guildService.settings(guildId);

    // Un refus (fonds insuffisants, mise hors limites) est privé et laisse le résultat précédent en place.
    await replyOnEconomyError(interaction, currencyName, async () => {
      const panel = await playRound(round, context, guildId, interaction.user.id, currencyName, interaction.id);

      await (panel ? update(interaction, panel) : respondPrivately(interaction, replayedPanel()));
    });
  },
};
