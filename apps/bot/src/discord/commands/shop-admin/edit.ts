import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { replyOnShopError } from "@/discord/commands/shop/shared.ts";
import { itemAutocomplete } from "@/discord/commands/shop-admin/shared.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { draftFromItem } from "@/discord/shop-admin/item-draft.ts";
import { itemEditorPanel } from "@/discord/shop-admin/item-editor-panel.ts";
import { respond } from "@/discord/ui/replies.ts";
import { ShopError } from "@/domain/shop/shop-error.ts";

const text = messages.shopAdmin;

/** `/shop-admin edit` : ouvre l'éditeur sur un article existant (l'effet et les conditions de vente se règlent depuis le panneau). */
export const editItemCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("edit")
    .setDescription(text.edit.description)
    .addStringOption((option) => option.setName("item").setDescription(messages.shop.itemOption).setAutocomplete(true).setRequired(true))
    .toJSON(),
  requiredRole: "admin",
  autocomplete: itemAutocomplete,
  async execute(interaction, { shopService, guildService, itemDrafts }) {
    const guildId = guildIdOf(interaction);
    const { currencyName } = await guildService.settings(guildId);

    await replyOnShopError(interaction, currencyName, async () => {
      const item = await shopService.item(guildId, interaction.options.getString("item", true));

      if (!item || item.archivedAt) {
        throw new ShopError("item_not_found");
      }

      const { categories } = await shopService.catalog(guildId);
      const categoryName = categories.find((category) => category.id === item.categoryId)?.name ?? "";
      const draft = itemDrafts.open(guildId, interaction.user.id, draftFromItem(item, categoryName));

      await respond(interaction, itemEditorPanel(draft, interaction.user.id, currencyName), { ephemeral: true });
    });
  },
};
