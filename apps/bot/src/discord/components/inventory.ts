import { buildInventoryPanel } from "@/discord/commands/player/inventory-panel.ts";
import { usePanel } from "@/discord/commands/player/use-panel.ts";
import { replyOnShopError } from "@/discord/commands/shop/shared.ts";
import type { ComponentHandler } from "@/discord/components/handler.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { update } from "@/discord/ui/replies.ts";

/** Inventaire : le menu utilise un objet, le bouton de retour ramène à l'inventaire à jour. */
export const inventoryComponents: ComponentHandler = {
  namespace: "iv",
  async handle(interaction, context, id) {
    const guildId = guildIdOf(interaction);

    if (interaction.isStringSelectMenu() && id.action === "use") {
      const { currencyName } = await context.guildService.settings(guildId);

      await replyOnShopError(interaction, currencyName, async () => {
        const result = await context.shopService.use(guildId, id.ownerId, interaction.values[0] ?? "", `shop:use:${interaction.id}`);

        await update(interaction, usePanel(result, currencyName, id.ownerId));
      });
    } else if (interaction.isButton() && id.action === "back") {
      await update(interaction, await buildInventoryPanel(context, guildId, id.ownerId));
    }
  },
};
