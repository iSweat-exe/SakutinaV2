import { SlashCommandSubcommandBuilder, type SlashCommandIntegerOption } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { replayedPanel, replyOnEconomyError } from "@/discord/commands/economy/shared.ts";
import { formatPrice } from "@/discord/commands/market/shared.ts";
import { formatCoins, formatDuration, formatShort } from "@/discord/formatting.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { createPanel, successPanel } from "@/discord/ui/panels.ts";
import { respond, respondPrivately } from "@/discord/ui/replies.ts";
import { EconomyError } from "@/domain/economy/economy-error.ts";
import { NASDAQ_MAX_SHARES } from "@/domain/economy/economy-rules.ts";
import { saleProceeds } from "@/domain/economy/economy-rules.ts";
import { dayChangePercent } from "@/domain/market/nasdaq.ts";

/** `/market nasdaq` : le cours réel du Nasdaq-100, sa variation du jour, d'où il vient et ce que le membre en détient. */
export const nasdaqCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("nasdaq")
    .setDescription(messages.market.nasdaq.view.description)
    .toJSON(),
  requiredRole: "member",
  async execute(interaction, { economyService, guildService, quoteService }) {
    const guildId = guildIdOf(interaction);
    const text = messages.market.nasdaq.view;
    const [quote, account, settings] = await Promise.all([
      quoteService.current(),
      economyService.getAccount(guildId, interaction.user.id),
      guildService.settings(guildId),
    ]);
    const currency = settings.currencyName;

    if (!quote) {
      await respondPrivately(interaction, createPanel({ category: "casino", title: text.title, description: text.none }));
      return;
    }

    const percent = dayChangePercent(quote);
    const change =
      percent === null
        ? text.noChange
        : text.change(percent >= 0 ? "+" : "−", Math.abs(percent).toLocaleString("fr-FR", { maximumFractionDigits: 2 }));
    const age = formatDuration(Date.now() - quote.fetchedAt.getTime());
    // La valeur de ce qu'on détient est celle d'une vente (frais déduits) : ce qu'on toucherait vraiment.
    const value = account.nasdaqShares > 0 ? saleProceeds(account.nasdaqShares, quote.priceCents).proceeds : 0;

    await respondPrivately(
      interaction,
      createPanel({
        category: "casino",
        title: text.title,
        description: [
          text.price(formatPrice(quote.priceCents, currency)),
          change,
          text.source(quote.source, `il y a ${age}`),
          quoteService.tradable(quote) ? null : text.stale,
          text.holding(account.nasdaqShares, NASDAQ_MAX_SHARES, formatCoins(value, currency)),
          `-# ${text.footer}`,
        ]
          .filter((line) => line !== null)
          .join("\n"),
      }),
    );
  },
};

/** Le cours à utiliser pour échanger : un cours récent, sinon la bourse est fermée pour ce membre. */
async function tradableQuote(quoteService: Parameters<Command["execute"]>[1]["quoteService"]) {
  const quote = await quoteService.current();

  if (!quoteService.tradable(quote)) {
    throw new EconomyError("market_closed");
  }

  return quote;
}

const countOption = (option: SlashCommandIntegerOption) =>
  option.setName("count").setDescription(messages.market.countOption).setMinValue(1).setMaxValue(NASDAQ_MAX_SHARES).setRequired(true);

/** `/market nasdaq-buy` : un ordre au cours réel ; le serveur est la contrepartie et l'argent passe par la réserve. */
export const nasdaqBuyCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("nasdaq-buy")
    .setDescription(messages.market.nasdaq.buy.description)
    .addIntegerOption(countOption)
    .toJSON(),
  requiredRole: "member",
  async execute(interaction, { economyService, guildService, quoteService }) {
    const guildId = guildIdOf(interaction);
    const { currencyName } = await guildService.settings(guildId);

    await replyOnEconomyError(interaction, currencyName, async () => {
      const quote = await tradableQuote(quoteService);
      const result = await economyService.buyNasdaq(
        guildId,
        interaction.user.id,
        interaction.options.getInteger("count", true),
        interaction.id,
        quote.priceCents,
      );

      if (result.replayed) {
        await respond(interaction, replayedPanel(), { ephemeral: true });
        return;
      }

      const text = messages.market.nasdaq.buy;

      await respond(
        interaction,
        successPanel({
          category: "casino",
          title: text.title,
          description: text.text(
            result.shares,
            formatPrice(result.priceCents, currencyName),
            formatCoins(result.value + result.fee, currencyName),
            formatCoins(result.fee, currencyName),
            formatShort(result.account.wallet),
          ),
        }),
      );
    });
  },
};

/** `/market nasdaq-sell` : un ordre au cours réel ; la réserve paie, jamais plus de 2 % de son solde par vente. */
export const nasdaqSellCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("nasdaq-sell")
    .setDescription(messages.market.nasdaq.sell.description)
    .addIntegerOption(countOption)
    .toJSON(),
  requiredRole: "member",
  async execute(interaction, { economyService, guildService, quoteService }) {
    const guildId = guildIdOf(interaction);
    const { currencyName } = await guildService.settings(guildId);

    await replyOnEconomyError(interaction, currencyName, async () => {
      const quote = await tradableQuote(quoteService);
      const result = await economyService.sellNasdaq(
        guildId,
        interaction.user.id,
        interaction.options.getInteger("count", true),
        interaction.id,
        quote.priceCents,
      );

      if (result.replayed) {
        await respond(interaction, replayedPanel(), { ephemeral: true });
        return;
      }

      const text = messages.market.nasdaq.sell;

      await respond(
        interaction,
        successPanel({
          category: "casino",
          title: text.title,
          description: text.text(
            result.shares,
            formatPrice(result.priceCents, currencyName),
            formatCoins(result.value - result.fee, currencyName),
            formatCoins(result.fee, currencyName),
            formatShort(result.account.wallet),
          ),
        }),
      );
    });
  },
};
