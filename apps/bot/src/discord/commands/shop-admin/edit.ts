import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { replyOnShopError } from "@/discord/commands/shop/shared.ts";
import { recordAudit } from "@/discord/audit.ts";
import { itemAutocomplete, refuse } from "@/discord/commands/shop-admin/shared.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { successPanel } from "@/discord/ui/panels.ts";
import { respond } from "@/discord/ui/replies.ts";
import { ShopError } from "@/domain/shop/shop-error.ts";

const text = messages.shopAdmin;

/** `/shop-admin edit` : change les champs simples d'un article (l'effet et les conditions : depuis le panneau). */
export const editItemCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("edit")
    .setDescription(text.edit.description)
    .addStringOption((option) => option.setName("item").setDescription(messages.shop.itemOption).setAutocomplete(true).setRequired(true))
    .addStringOption((option) => option.setName("name").setDescription(text.options.name).setMaxLength(60))
    .addStringOption((option) => option.setName("description").setDescription(text.options.description).setMaxLength(300))
    .addIntegerOption((option) => option.setName("price").setDescription(text.options.price).setMinValue(1).setMaxValue(1_000_000_000))
    .addIntegerOption((option) => option.setName("limit").setDescription(text.options.limit).setMinValue(1).setMaxValue(1_000_000))
    .addStringOption((option) => option.setName("category").setDescription(text.options.category).setMaxLength(40))
    .addBooleanOption((option) => option.setName("active").setDescription(text.options.active))
    .addBooleanOption((option) => option.setName("transferable").setDescription(text.options.transferable))
    .addBooleanOption((option) => option.setName("sellable").setDescription(text.options.sellable))
    .addStringOption((option) => option.setName("icon").setDescription(text.options.icon).setMaxLength(16))
    .toJSON(),
  requiredRole: "admin",
  autocomplete: itemAutocomplete,
  async execute(interaction, context) {
    const { shopService, guildService } = context;
    const guildId = guildIdOf(interaction);
    const { currencyName } = await guildService.settings(guildId);
    const options = interaction.options;
    const changed = ["name", "description", "price", "limit", "category", "active", "transferable", "sellable", "icon"].some(
      (name) => options.get(name) !== null,
    );

    if (!changed) {
      await refuse(interaction, text.edit.title, text.edit.nothing);
      return;
    }

    await replyOnShopError(interaction, currencyName, async () => {
      const item = await shopService.item(guildId, options.getString("item", true));

      if (!item || item.archivedAt) {
        throw new ShopError("item_not_found");
      }

      const category = options.getString("category");
      const saved = await shopService.saveItem(
        guildId,
        {
          ...item,
          name: options.getString("name") ?? item.name,
          description: options.getString("description") ?? item.description,
          price: options.getInteger("price") ?? item.price,
          maxPerMember: options.getInteger("limit") ?? item.maxPerMember,
          categoryId: category ? (await shopService.categoryNamed(guildId, category)).id : item.categoryId,
          active: options.getBoolean("active") ?? item.active,
          transferable: options.getBoolean("transferable") ?? item.transferable,
          sellable: options.getBoolean("sellable") ?? item.sellable,
          icon: options.getString("icon") ?? item.icon,
        },
        item.id,
      );

      await recordAudit(context, guildId, "shop.item.updated", interaction.user.id, null, { item: saved.name, itemId: saved.id, price: saved.price, active: saved.active });
      await respond(interaction, successPanel({ category: "admin", title: text.edit.title, description: `**${saved.name}**` }), { ephemeral: true });
    });
  },
};
