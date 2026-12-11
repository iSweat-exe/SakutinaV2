import { LabelBuilder, ModalBuilder, TextInputBuilder, TextInputStyle } from "discord.js";

import { encodeId } from "@/discord/components/custom-id.ts";
import type { ComponentHandler } from "@/discord/components/handler.ts";
import { purchase, purchasePanel } from "@/discord/commands/shop/shop-flow.ts";
import { buildItemPanel, buildShopPanel } from "@/discord/commands/shop/shop-panel.ts";
import { replyOnShopError } from "@/discord/commands/shop/shared.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { errorPanel } from "@/discord/ui/panels.ts";
import { respondPrivately, update } from "@/discord/ui/replies.ts";
import { MAX_QUANTITY } from "@/domain/shop/shop-rules.ts";

/** Entier entre 1 et 100, ou `null`. */
export function parseQuantity(raw: string): number | null {
  const value = raw.trim();

  return /^\d{1,3}$/.test(value) && Number(value) >= 1 && Number(value) <= MAX_QUANTITY ? Number(value) : null;
}

/** Catalogue, détail d'un article et achat : l'état de la vue (catégorie, page) voyage dans les identifiants. */
export const shopComponents: ComponentHandler = {
  namespace: "sh",
  async handle(interaction, context, id) {
    const guildId = guildIdOf(interaction);
    const ownerId = id.ownerId;

    if (interaction.isStringSelectMenu()) {
      if (id.action === "cat") {
        await update(interaction, await buildShopPanel(context, guildId, ownerId, interaction.values[0] ?? "all", 1));
      } else if (id.action === "pick") {
        await update(interaction, await buildItemPanel(context, guildId, ownerId, interaction.values[0] ?? ""));
      }

      return;
    }

    if (interaction.isButton()) {
      if (id.action === "page") {
        await update(interaction, await buildShopPanel(context, guildId, ownerId, id.args[0] ?? "all", Number(id.args[1]) || 1));
      } else if (id.action === "buy") {
        const { currencyName } = await context.guildService.settings(guildId);

        await replyOnShopError(interaction, currencyName, async () => {
          const { result, currency } = await purchase(context, interaction, guildId, id.args[0] ?? "", Number(id.args[1]) || 1);

          await update(interaction, purchasePanel(result, currency, ownerId));
        });
      } else if (id.action === "many") {
        await interaction.showModal(
          new ModalBuilder()
            .setCustomId(encodeId("sh", "qty", ownerId, id.args[0] ?? ""))
            .setTitle(messages.shop.detail.quantityTitle)
            .addLabelComponents(
              new LabelBuilder()
                .setLabel(messages.shop.detail.quantityLabel)
                .setTextInputComponent(
                  new TextInputBuilder().setCustomId("quantity").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(3),
                ),
            ),
        );
      }

      return;
    }

    if (interaction.isModalSubmit() && id.action === "qty") {
      const quantity = parseQuantity(interaction.fields.getTextInputValue("quantity"));

      if (quantity === null) {
        await respondPrivately(
          interaction,
          errorPanel({ category: "economy", title: messages.shop.errors.quantityTitle, description: messages.shop.detail.invalidQuantity }),
        );
        return;
      }

      const { currencyName } = await context.guildService.settings(guildId);

      await replyOnShopError(interaction, currencyName, async () => {
        const { result, currency } = await purchase(context, interaction, guildId, id.args[0] ?? "", quantity);

        await update(interaction, purchasePanel(result, currency, ownerId));
      });
    }
  },
};
