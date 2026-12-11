import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { itemLabel, nameChoices, replyOnShopError } from "@/discord/commands/shop/shared.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { successPanel } from "@/discord/ui/panels.ts";
import { errorPanel } from "@/discord/ui/panels.ts";
import { respond, respondPrivately } from "@/discord/ui/replies.ts";
import { MAX_QUANTITY } from "@/domain/shop/shop-rules.ts";

/** `/player gift` : offre des exemplaires d'un objet transférable à un autre membre. */
export const giftCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("gift")
    .setDescription(messages.player.gift.description)
    .addUserOption((option) => option.setName("member").setDescription(messages.economy.memberOption).setRequired(true))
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
        stacks.filter((stack) => stack.item.transferable).map((stack) => stack.item),
        interaction.options.getFocused(),
      ),
    );
  },
  async execute(interaction, { shopService, guildService }) {
    const guildId = guildIdOf(interaction);
    const recipient = interaction.options.getUser("member", true);
    const { currencyName } = await guildService.settings(guildId);
    const text = messages.player.gift;

    if (recipient.bot) {
      await respondPrivately(interaction, errorPanel({ category: "economy", title: text.title, description: text.bot }));
      return;
    }

    await replyOnShopError(interaction, currencyName, async () => {
      const quantity = interaction.options.getInteger("quantity") ?? 1;
      const item = await shopService.gift(
        guildId,
        interaction.user.id,
        recipient.id,
        interaction.options.getString("item", true),
        quantity,
      );

      await respond(
        interaction,
        successPanel({ category: "economy", title: text.title, description: text.text(itemLabel(item), quantity, `<@${recipient.id}>`) }),
      );
    });
  },
};
