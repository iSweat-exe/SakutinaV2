import type { ComponentHandler } from "@/discord/components/handler.ts";
import { formatCoins } from "@/discord/formatting.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { buildHub, reel, startCast } from "@/discord/professions/fishing-flow.ts";
import { replyOnProfessionError } from "@/discord/professions/shared.ts";
import { acknowledge, update } from "@/discord/ui/replies.ts";
import { BAIT_ID } from "@/domain/professions/fishing.ts";
import { MAX_BATCH } from "@/domain/professions/profession-rules.ts";

const text = messages.job.fishing;

/** Les boutons de la pêche : lancer, acheter des appâts, remonter la ligne (secours de la réaction). */
export const fishingComponents: ComponentHandler = {
  namespace: "fs",
  async handle(interaction, context, id) {
    if (!interaction.isButton()) {
      return;
    }

    const guildId = guildIdOf(interaction);
    const { currencyName } = await context.guildService.settings(guildId);

    await replyOnProfessionError(interaction, currencyName, async () => {
      if (id.action === "reel") {
        // Le message est modifié par le gestionnaire de la ligne : ici on accuse seulement réception.
        await acknowledge(interaction);
        await reel(context, guildId, id.ownerId);
      } else if (id.action === "cast") {
        await startCast(interaction, context);
      } else if (id.action === "bait") {
        const quantity = Math.min(Math.max(Number(id.args[0]) || 1, 1), MAX_BATCH);
        const run = await context.professionService.buy(guildId, id.ownerId, BAIT_ID, quantity, interaction.id);
        const note = run.replayed
          ? undefined
          : text.boughtBait(
              run.result.quantity,
              formatCoins(run.result.cost, currencyName),
              formatCoins(run.result.walletAfter, currencyName),
            );

        await update(interaction, await buildHub(context, guildId, id.ownerId, note));
      }
    });
  },
};
