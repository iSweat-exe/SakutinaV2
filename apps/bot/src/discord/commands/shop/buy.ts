import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { purchase, purchasePanel } from "@/discord/commands/shop/shop-flow.ts";
import { nameChoices, onSale, replyOnShopError } from "@/discord/commands/shop/shared.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { respond } from "@/discord/ui/replies.ts";
import { MAX_QUANTITY } from "@/domain/shop/shop-rules.ts";

/** `/shop buy` : un achat direct, avec complétion du nom parmi les articles en vente. */
export const shopBuyCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("buy")
    .setDescription(messages.shop.buy.description)
    .addStringOption((option) => option.setName("item").setDescription(messages.shop.itemOption).setAutocomplete(true).setRequired(true))
    .addIntegerOption((option) =>
      option.setName("quantity").setDescription(messages.shop.quantityOption).setMinValue(1).setMaxValue(MAX_QUANTITY).setRequired(false),
    )
    .toJSON(),
  requiredRole: "member",
  async autocomplete(interaction, { shopService }) {
    const { items } = await shopService.catalog(guildIdOf(interaction));

    await interaction.respond(nameChoices(onSale(items, new Date()), interaction.options.getFocused()));
  },
  async execute(interaction, context) {
    const guildId = guildIdOf(interaction);
    const { currencyName } = await context.guildService.settings(guildId);

    await replyOnShopError(interaction, currencyName, async () => {
      const { result, currency } = await purchase(
        context,
        interaction,
        guildId,
        interaction.options.getString("item", true),
        interaction.options.getInteger("quantity") ?? 1,
      );

      await respond(interaction, purchasePanel(result, currency, interaction.user.id), { ephemeral: true });
    });
  },
};
