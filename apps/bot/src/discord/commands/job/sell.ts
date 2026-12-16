import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { replayedPanel } from "@/discord/commands/economy/shared.ts";
import { formatCoins } from "@/discord/formatting.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { itemName, replyOnProfessionError } from "@/discord/professions/shared.ts";
import { successPanel } from "@/discord/ui/panels.ts";
import { respond, respondPrivately } from "@/discord/ui/replies.ts";
import { MAX_BATCH } from "@/domain/professions/profession-rules.ts";

const text = messages.job;

/** `/job sell` : vend une ressource au marché du serveur ; sans quantité, tout le stock. */
export const jobSellCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("sell")
    .setDescription(text.sell.description)
    .addStringOption((option) => option.setName("item").setDescription(text.itemOption).setRequired(true).setAutocomplete(true))
    .addIntegerOption((option) => option.setName("quantity").setDescription(text.quantityOption).setMinValue(1).setMaxValue(MAX_BATCH))
    .toJSON(),
  requiredRole: "member",
  async autocomplete(interaction, { professionService }) {
    const focused = interaction.options.getFocused().toLowerCase();
    const inventory = await professionService.inventory(guildIdOf(interaction), interaction.user.id);

    await interaction.respond(
      inventory.stacks
        .filter((stack) => stack.item.kind === "product" && itemName(stack.item.id).toLowerCase().includes(focused))
        .slice(0, 25)
        .map((stack) => ({ name: `${itemName(stack.item.id)} (×${stack.quantity})`, value: stack.item.id })),
    );
  },
  async execute(interaction, { professionService, guildService }) {
    const guildId = guildIdOf(interaction);
    const { currencyName } = await guildService.settings(guildId);

    await replyOnProfessionError(interaction, currencyName, async () => {
      const run = await professionService.sell(
        guildId,
        interaction.user.id,
        interaction.options.getString("item", true),
        interaction.options.getInteger("quantity") ?? "all",
        interaction.id,
      );

      if (run.replayed) {
        await respondPrivately(interaction, replayedPanel());

        return;
      }

      const { item, quote, requested, walletAfter } = run.result;

      await respond(
        interaction,
        successPanel({
          category: "economy",
          title: text.sell.title,
          description: [
            text.sell.done(
              itemName(item.id),
              quote.quantity,
              formatCoins(quote.total, currencyName),
              formatCoins(walletAfter, currencyName),
            ),
            quote.quantity > 1
              ? `-# ${text.sell.range(formatCoins(quote.firstUnit, currencyName), formatCoins(quote.lastUnit, currencyName))}`
              : null,
            quote.quantity < requested ? text.sell.partial(quote.quantity, requested) : null,
          ]
            .filter((line): line is string => line !== null)
            .join("\n"),
        }),
        { ephemeral: true },
      );
    });
  },
};
