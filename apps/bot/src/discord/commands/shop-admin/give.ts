import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { itemLabel, replyOnShopError } from "@/discord/commands/shop/shared.ts";
import { itemAutocomplete } from "@/discord/commands/shop-admin/shared.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { successPanel } from "@/discord/ui/panels.ts";
import { respond } from "@/discord/ui/replies.ts";
import { ShopError } from "@/domain/shop/shop-error.ts";
import { recordAudit } from "@/discord/audit.ts";

const options = messages.shopAdmin.options;

function adjustCommand(name: "give" | "take"): Command {
  const text = messages.shopAdmin[name];
  const sign = name === "give" ? 1 : -1;

  return {
    definition: new SlashCommandSubcommandBuilder()
      .setName(name)
      .setDescription(text.description)
      .addUserOption((option) => option.setName("member").setDescription(options.member).setRequired(true))
      .addStringOption((option) => option.setName("item").setDescription(messages.shop.itemOption).setAutocomplete(true).setRequired(true))
      .addIntegerOption((option) => option.setName("quantity").setDescription(options.quantity).setMinValue(1).setMaxValue(10_000))
      .toJSON(),
    requiredRole: "admin",
    autocomplete: itemAutocomplete,
    async execute(interaction, context) {
      const { shopService, guildService } = context;
      const guildId = guildIdOf(interaction);
      const member = interaction.options.getUser("member", true);
      const { currencyName } = await guildService.settings(guildId);

      await replyOnShopError(interaction, currencyName, async () => {
        const itemId = interaction.options.getString("item", true);
        const item = await shopService.item(guildId, itemId);

        if (!item) {
          throw new ShopError("item_not_found");
        }

        const quantity = interaction.options.getInteger("quantity") ?? 1;
        const total = await shopService.adjustInventory(guildId, member.id, itemId, sign * quantity);

        await recordAudit(context, guildId, name === "give" ? "shop.give" : "shop.take", interaction.user.id, member.id, {
          item: item.name,
          itemId: item.id,
          quantity,
        });
        await respond(
          interaction,
          successPanel({
            category: "admin",
            title: text.title,
            description: text.text(itemLabel(item), quantity, `<@${member.id}>`, total),
          }),
          { ephemeral: true },
        );
      });
    },
  };
}

/** `/shop-admin give` : donne des exemplaires d'un article à un membre, sans le faire payer. Journalisé. */
export const giveCommand = adjustCommand("give");

/** `/shop-admin take` : retire des exemplaires à un membre. Journalisé. */
export const takeCommand = adjustCommand("take");
