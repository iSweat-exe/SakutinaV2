import { encodeId } from "@/discord/components/custom-id.ts";
import { formatCoins } from "@/discord/formatting.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { itemLabel, memberContextOf, roleMention, untilText } from "@/discord/commands/shop/shared.ts";
import { messages } from "@/discord/messages.ts";
import { button, buttonRow } from "@/discord/ui/controls.ts";
import { successPanel, type Panel } from "@/discord/ui/panels.ts";
import type { BuyResult, SellResult } from "@/domain/shop/shop-service.ts";
import type { ShopItem } from "@/domain/shop/shop-types.ts";
import { replayedPanel } from "@/discord/commands/economy/shared.ts";
import type { ChatInputCommandInteraction, MessageComponentInteraction, ModalSubmitInteraction } from "discord.js";

type Acting = ChatInputCommandInteraction | MessageComponentInteraction | ModalSubmitInteraction;

const backButton = (ownerId: string) => button({ id: encodeId("sh", "page", ownerId, "all", 1), label: messages.shop.detail.back });

/** Achète pour l'auteur de l'interaction (la clé d'idempotence est l'interaction : un rejeu ne paie pas deux fois). */
export async function purchase(
  context: HandlerContext,
  interaction: Acting,
  guildId: string,
  itemId: string,
  quantity: number,
): Promise<{ result: BuyResult; item: ShopItem | null; currency: string }> {
  const [{ currencyName: currency }, item] = await Promise.all([
    context.guildService.settings(guildId),
    context.shopService.item(guildId, itemId),
  ]);
  const result = await context.shopService.buy(
    guildId,
    interaction.user.id,
    itemId,
    quantity,
    memberContextOf(interaction),
    `shop:buy:${interaction.id}`,
  );

  if (!result.replayed) {
    context.progressService.note(guildId, interaction.user.id, "shop_buys", quantity);
  }

  return { result, item, currency };
}

/** Le panneau d'un achat réussi (ou déjà enregistré). */
export function purchasePanel(result: BuyResult, currency: string, ownerId: string): Panel {
  if (result.replayed) {
    return replayedPanel();
  }

  const text = messages.shop.buy;
  const { item, purchase: record } = result;
  const notes = [
    result.role ? text.role(roleMention(result.role.roleId), result.roleExpiresAt ? untilText(result.roleExpiresAt) : null) : null,
    result.effects.length > 0
      ? text.boost(
          untilText(
            result.effects.reduce(
              (latest, effect) => (effect.expiresAt > latest ? effect.expiresAt : latest),
              result.effects[0]!.expiresAt,
            ),
          ),
        )
      : null,
    item.kind === "object" || item.kind === "consumable" ? text.stored : null,
  ].filter((line): line is string => line !== null);

  return successPanel({
    category: "economy",
    title: text.title,
    description: [
      text.text(itemLabel(item), record.quantity, formatCoins(result.total, currency), formatCoins(result.walletAfter, currency)),
      ...notes,
    ].join("\n"),
    rows: [buttonRow(backButton(ownerId))],
  });
}

export function sellPanel(result: SellResult, currency: string): Panel {
  if (result.replayed) {
    return replayedPanel();
  }

  const text = messages.shop.sell;

  return successPanel({
    category: "economy",
    title: text.title,
    description: text.text(
      itemLabel(result.item),
      result.quantity,
      formatCoins(result.payout, currency),
      formatCoins(result.walletAfter, currency),
    ),
  });
}
