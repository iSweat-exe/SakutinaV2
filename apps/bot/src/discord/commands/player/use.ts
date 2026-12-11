import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { usePanel } from "@/discord/commands/player/use-panel.ts";
import { nameChoices, replyOnShopError, usableStacks } from "@/discord/commands/shop/shared.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { respond } from "@/discord/ui/replies.ts";

/** `/player use` : utilise un exemplaire d'un objet (coffre, boost, rôle, protection…). */
export const useCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("use")
    .setDescription(messages.player.use.description)
    .addStringOption((option) => option.setName("item").setDescription(messages.shop.itemOption).setAutocomplete(true).setRequired(true))
    .toJSON(),
  requiredRole: "member",
  async autocomplete(interaction, { shopService }) {
    const { stacks } = await shopService.inventory(guildIdOf(interaction), interaction.user.id);

    await interaction.respond(
      nameChoices(
        usableStacks(stacks).map((stack) => stack.item),
        interaction.options.getFocused(),
      ),
    );
  },
  async execute(interaction, { shopService, guildService }) {
    const guildId = guildIdOf(interaction);
    const { currencyName } = await guildService.settings(guildId);

    await replyOnShopError(interaction, currencyName, async () => {
      const result = await shopService.use(
        guildId,
        interaction.user.id,
        interaction.options.getString("item", true),
        `shop:use:${interaction.id}`,
      );

      await respond(interaction, usePanel(result, currencyName, interaction.user.id), { ephemeral: true });
    });
  },
};
