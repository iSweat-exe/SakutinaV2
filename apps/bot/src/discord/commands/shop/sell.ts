import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { sellPanel } from "@/discord/commands/shop/shop-flow.ts";
import { nameChoices, replyOnShopError } from "@/discord/commands/shop/shared.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { respond } from "@/discord/ui/replies.ts";
import { MAX_QUANTITY } from "@/domain/shop/shop-rules.ts";

/** `/shop sell` : revend un objet au serveur pour une part de son prix, payée par la réserve. */
export const shopSellCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("sell")
    .setDescription(messages.shop.sell.description)
    .addStringOption((option) => option.setName("item").setDescription(messages.shop.itemOption).setAutocomplete(true).setRequired(true))
    .addIntegerOption((option) =>
      option.setName("quantity").setDescription(messages.shop.quantityOption).setMinValue(1).setMaxValue(MAX_QUANTITY).setRequired(false),
    )
    .toJSON(),
  requiredRole: "member",
  async autocomplete(interaction, { shopService }) {
    const { stacks } = await shopService.inventory(guildIdOf(interaction), interaction.user.id);

    await interaction.respond(
      nameChoices(
        stacks.filter((stack) => stack.item.sellable).map((stack) => stack.item),
        interaction.options.getFocused(),
      ),
    );
  },
  async execute(interaction, { shopService, guildService }) {
    const guildId = guildIdOf(interaction);
    const { currencyName } = await guildService.settings(guildId);

    await replyOnShopError(interaction, currencyName, async () => {
      const result = await shopService.sell(
        guildId,
        interaction.user.id,
        interaction.options.getString("item", true),
        interaction.options.getInteger("quantity") ?? 1,
        `shop:sell:${interaction.id}`,
      );

      await respond(interaction, sellPanel(result, currencyName), { ephemeral: true });
    });
  },
};
