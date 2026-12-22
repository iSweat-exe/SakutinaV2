import type {
  AutocompleteInteraction,
  ChatInputCommandInteraction,
  GuildMember,
  MessageComponentInteraction,
  ModalSubmitInteraction,
} from "discord.js";

import { replyOnEconomyError } from "@/discord/commands/economy/shared.ts";
import { discordTime, formatCoins } from "@/discord/formatting.ts";
import { messages } from "@/discord/messages.ts";
import { errorPanel, warningPanel } from "@/discord/ui/panels.ts";
import { respondPrivately, type Repliable } from "@/discord/ui/replies.ts";
import { formatDuration } from "@/domain/shop/shop-catalog.ts";
import { ShopError } from "@/domain/shop/shop-error.ts";
import { isAvailable } from "@/domain/shop/shop-rules.ts";
import type { InventoryStack, ItemEffect, MemberContext, ShopItem } from "@/domain/shop/shop-types.ts";

type AnyInteraction = ChatInputCommandInteraction | MessageComponentInteraction | ModalSubmitInteraction | AutocompleteInteraction;

/** Rôles et date d'arrivée de celui qui agit, pour les prérequis d'un article. */
export function memberContextOf(interaction: AnyInteraction): MemberContext {
  const member = interaction.member as GuildMember | null;
  const roles = member?.roles;
  const roleIds = Array.isArray(roles) ? roles : roles && "cache" in roles ? [...roles.cache.keys()] : [];
  const joined = member && "joinedAt" in member ? member.joinedAt : null;

  return { roleIds, joinedAt: joined instanceof Date ? joined : null };
}

export const itemLabel = (item: Pick<ShopItem, "name" | "icon">): string => (item.icon ? `${item.icon} ${item.name}` : item.name);

/** Cible(s) d'un boost, en français : « le gain de /economy work, les intérêts de la banque ». */
export function targetsText(targets: readonly string[]): string {
  const names = messages.shop.effects.targets;

  return targets.map((target) => names[target as keyof typeof names] ?? target).join(", ");
}

export const roleMention = (roleId: string): string => `<@&${roleId}>`;

/** Ce que fait un article, en une phrase. */
export function describeEffect(effect: ItemEffect, currency: string): string {
  const text = messages.shop.effects;

  switch (effect.type) {
    case "none":
      return text.none;
    case "role":
      return text.role(roleMention(effect.roleId), effect.durationSeconds ? formatDuration(effect.durationSeconds) : null);
    case "boost":
      return text.boost(
        targetsText(effect.targets),
        String(effect.percent / 100).replace(".", ","),
        formatDuration(effect.durationSeconds),
      );
    case "money":
      return text.money(formatCoins(effect.min, currency), formatCoins(effect.max, currency));
    case "work_reset":
      return text.workReset;
    case "tax_shield":
      return text.taxShield(formatDuration(effect.durationSeconds));
  }
}

export const untilText = (date: Date): string => discordTime(date, "R");

/** Les articles actuellement en vente, regroupés comme dans le catalogue. */
export const onSale = (items: readonly ShopItem[], now: Date): ShopItem[] => items.filter((item) => isAvailable(item, now));

/** Les objets de l'inventaire qui ont un effet à utiliser. */
export const usableStacks = (stacks: readonly InventoryStack[]): InventoryStack[] =>
  stacks.filter((stack) => stack.item.effect.type !== "none");

/** Le refus métier d'une opération de boutique, en panneau clair et privé. */
export function shopRefusal(error: ShopError) {
  const text = messages.shop.errors;
  const { details } = error;

  switch (error.code) {
    case "shop_closed":
      return warningPanel({ category: "economy", title: text.closedTitle, description: text.closed });
    case "item_not_found":
      return errorPanel({ category: "economy", title: text.notFoundTitle, description: text.notFound });
    case "item_unavailable":
      return warningPanel({ category: "economy", title: text.unavailableTitle, description: text.unavailable });
    case "sold_out":
      return warningPanel({ category: "economy", title: text.soldOutTitle, description: text.soldOut(details.available ?? 0) });
    case "limit_reached":
      return warningPanel({
        category: "economy",
        title: text.limitTitle,
        description: text.limit(details.max ?? 0, details.available ?? 0),
      });
    case "requirement_unmet":
      return warningPanel({
        category: "economy",
        title: text.requirementTitle,
        description:
          details.requirement === "days"
            ? text.requirement.days(details.days ?? 0)
            : details.requirement === "item"
              ? text.requirement.item(details.itemName ?? "?")
              : text.requirement.role,
      });
    case "invalid_quantity":
      return errorPanel({ category: "economy", title: text.quantityTitle, description: text.quantity(details.max ?? 100) });
    case "not_owned":
      return errorPanel({ category: "economy", title: text.notOwnedTitle, description: text.notOwned(details.available ?? 0) });
    case "not_sellable":
      return errorPanel({ category: "economy", title: text.notSellableTitle, description: text.notSellable });
    case "not_transferable":
      return errorPanel({ category: "economy", title: text.notTransferableTitle, description: text.notTransferable });
    case "not_usable":
      return warningPanel({ category: "economy", title: text.notUsableTitle, description: text.notUsable });
    case "nothing_to_reset":
      return warningPanel({ category: "economy", title: text.nothingToResetTitle, description: text.nothingToReset });
    case "self_gift":
      return errorPanel({ category: "economy", title: text.selfGiftTitle, description: text.selfGift });
    case "role_unavailable":
      return errorPanel({ category: "economy", title: text.roleUnavailableTitle, description: text.roleUnavailable });
    case "role_owned":
      return warningPanel({ category: "economy", title: text.roleOwnedTitle, description: text.roleOwned });
    case "role_failed":
      return errorPanel({ category: "economy", title: text.roleFailedTitle, description: text.roleFailed });
    case "invalid_item":
      return errorPanel({ category: "economy", title: text.invalidItemTitle, description: text.invalidItem(details.reason ?? "?") });
  }
}

/** Exécute une opération de boutique : un refus métier (boutique ou économie) devient un panneau clair et privé. */
export async function replyOnShopError(interaction: Repliable, currency: string, run: () => Promise<void>): Promise<void> {
  await replyOnEconomyError(interaction, currency, async () => {
    try {
      await run();
    } catch (error) {
      if (error instanceof ShopError) {
        await respondPrivately(interaction, shopRefusal(error));
        return;
      }

      throw error;
    }
  });
}

/** Propositions d'autocomplétion : nom contenant la saisie (sans tenir compte de la casse), 25 au plus. */
export function nameChoices(items: readonly Pick<ShopItem, "id" | "name" | "icon">[], typed: string): { name: string; value: string }[] {
  const needle = typed.trim().toLowerCase();

  return items
    .filter((item) => needle === "" || item.name.toLowerCase().includes(needle))
    .slice(0, 25)
    .map((item) => ({ name: itemLabel(item).slice(0, 100), value: item.id }));
}
