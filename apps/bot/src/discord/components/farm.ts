import { formatCoins } from "@/discord/formatting.ts";
import type { ComponentHandler } from "@/discord/components/handler.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { updateFarm } from "@/discord/professions/farm.ts";
import { itemName, replyOnProfessionError } from "@/discord/professions/shared.ts";
import { discordTime } from "@/discord/formatting.ts";
import { MAX_BATCH } from "@/domain/professions/profession-rules.ts";
import { seedIdOf } from "@/domain/professions/farming.ts";

const text = messages.job.farm;

/** Les contrôles de la ferme : récolter, planter, acheter des graines, actualiser. */
export const farmComponents: ComponentHandler = {
  namespace: "fm",
  async handle(interaction, context, id) {
    const guildId = guildIdOf(interaction);
    const ownerId = id.ownerId;
    const { currencyName } = await context.guildService.settings(guildId);

    await replyOnProfessionError(interaction, currencyName, async () => {
      if (interaction.isButton() && id.action === "refresh") {
        await updateFarm(interaction, context, ownerId);
      } else if (interaction.isButton() && id.action === "harvest") {
        const result = await context.farmingService.harvest(guildId, ownerId);
        const gathered = [...result.gathered].map(([crop, quantity]) => `${quantity} × ${itemName(crop)}`).join(", ");
        const notes = [
          gathered ? text.harvested(gathered) : null,
          result.withered > 0 ? text.witheredNote(result.withered) : null,
          result.xp > 0 ? text.xp(result.xp) : null,
          result.levelAfter > result.levelBefore ? text.levelUp(result.levelAfter) : null,
        ].filter((note): note is string => note !== null);

        await updateFarm(interaction, context, ownerId, notes);
      } else if (interaction.isStringSelectMenu() && id.action === "plant") {
        const cropId = interaction.values[0] ?? "";
        const result = await context.farmingService.plant(guildId, ownerId, cropId);

        await updateFarm(interaction, context, ownerId, [
          text.planted(itemName(result.crop.id), result.planted, discordTime(result.readyAt, "R")),
        ]);
      } else if (interaction.isStringSelectMenu() && id.action === "buy") {
        const [cropId = "", rawQuantity = ""] = (interaction.values[0] ?? "").split(":");
        const quantity = Number(rawQuantity);
        const run = await context.professionService.buy(
          guildId,
          ownerId,
          seedIdOf(cropId),
          Number.isInteger(quantity) ? Math.min(quantity, MAX_BATCH) : 0,
          interaction.id,
        );

        await updateFarm(
          interaction,
          context,
          ownerId,
          run.replayed
            ? []
            : [
                text.bought(
                  itemName(run.result.item.id),
                  run.result.quantity,
                  formatCoins(run.result.cost, currencyName),
                  formatCoins(run.result.walletAfter, currencyName),
                ),
              ],
        );
      }
    });
  },
};
