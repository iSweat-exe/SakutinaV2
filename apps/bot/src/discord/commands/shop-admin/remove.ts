import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { replyOnShopError } from "@/discord/commands/shop/shared.ts";
import { recordAudit } from "@/discord/audit.ts";
import { itemAutocomplete } from "@/discord/commands/shop-admin/shared.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { successPanel } from "@/discord/ui/panels.ts";
import { respond } from "@/discord/ui/replies.ts";

const text = messages.shopAdmin.remove;

/** `/shop-admin remove` : retire un article de la vente. Les membres qui le possèdent le gardent. */
export const removeItemCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("remove")
    .setDescription(text.description)
    .addStringOption((option) => option.setName("item").setDescription(messages.shop.itemOption).setAutocomplete(true).setRequired(true))
    .toJSON(),
  requiredRole: "admin",
  autocomplete: itemAutocomplete,
  async execute(interaction, context) {
    const { shopService, guildService } = context;
    const guildId = guildIdOf(interaction);
    const { currencyName } = await guildService.settings(guildId);

    await replyOnShopError(interaction, currencyName, async () => {
      const item = await shopService.archiveItem(guildId, interaction.options.getString("item", true));

      await recordAudit(context, guildId, "shop.item.archived", interaction.user.id, null, { item: item.name, itemId: item.id });
      await respond(interaction, successPanel({ category: "admin", title: text.title, description: text.text(item.name) }), {
        ephemeral: true,
      });
    });
  },
};
