import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { replyOnShopError } from "@/discord/commands/shop/shared.ts";
import { recordAudit } from "@/discord/audit.ts";
import { itemAutocomplete } from "@/discord/commands/shop-admin/shared.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { successPanel } from "@/discord/ui/panels.ts";
import { respond } from "@/discord/ui/replies.ts";

const text = messages.shopAdmin.stock;

/** `/shop-admin stock` : règle le stock d'un article ; sans nombre, il redevient illimité. */
export const stockCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("stock")
    .setDescription(text.description)
    .addStringOption((option) => option.setName("item").setDescription(messages.shop.itemOption).setAutocomplete(true).setRequired(true))
    .addIntegerOption((option) =>
      option.setName("count").setDescription(messages.shopAdmin.options.stock).setMinValue(0).setMaxValue(1_000_000),
    )
    .toJSON(),
  requiredRole: "admin",
  autocomplete: itemAutocomplete,
  async execute(interaction, context) {
    const { shopService, guildService } = context;
    const guildId = guildIdOf(interaction);
    const { currencyName } = await guildService.settings(guildId);

    await replyOnShopError(interaction, currencyName, async () => {
      const item = await shopService.setStock(
        guildId,
        interaction.options.getString("item", true),
        interaction.options.getInteger("count"),
      );

      await recordAudit(context, guildId, "shop.stock", interaction.user.id, null, { item: item.name, itemId: item.id, stock: item.stock });
      await respond(interaction, successPanel({ category: "admin", title: text.title, description: text.text(item.name, item.stock) }), {
        ephemeral: true,
      });
    });
  },
};
