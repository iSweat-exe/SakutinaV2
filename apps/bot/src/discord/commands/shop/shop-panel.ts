import { encodeId } from "@/discord/components/custom-id.ts";
import { discordTime, formatCoins } from "@/discord/formatting.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { describeEffect, itemLabel, onSale, roleMention } from "@/discord/commands/shop/shared.ts";
import { messages } from "@/discord/messages.ts";
import { button, buttonRow, selectRow } from "@/discord/ui/controls.ts";
import { createPanel, warningPanel, type Panel } from "@/discord/ui/panels.ts";
import { isStackable } from "@/domain/shop/shop-rules.ts";
import type { ShopItem } from "@/domain/shop/shop-types.ts";

export const SHOP_PAGE_SIZE = 5;

/** `all` (tout), `none` (sans catégorie) ou l'identifiant d'une catégorie. */
export type CategoryFilter = string;

const matches = (item: ShopItem, filter: CategoryFilter): boolean =>
  filter === "all" || (filter === "none" ? item.categoryId === null : item.categoryId === filter);

function itemLine(item: ShopItem, currency: string): string {
  const text = messages.shop;
  const facts = [
    text.kinds[item.kind],
    item.stock !== null ? (item.stock > 0 ? text.detail.stock(item.stock) : text.detail.soldOut) : null,
  ].filter((fact): fact is string => fact !== null);

  return `**${itemLabel(item)}** · ${formatCoins(item.price, currency)}\n-# ${facts.join(" · ")} — ${describeEffect(item.effect, currency)}`;
}

/** Une page du catalogue : articles en vente, choix de catégorie, menu pour voir un article, pages. */
export async function buildShopPanel(
  context: HandlerContext,
  guildId: string,
  ownerId: string,
  filter: CategoryFilter,
  page: number,
): Promise<Panel> {
  const text = messages.shop;
  const now = new Date();
  const [catalog, account, { currencyName: currency }] = await Promise.all([
    context.shopService.catalog(guildId),
    context.economyService.getAccount(guildId, ownerId),
    context.guildService.settings(guildId),
  ]);

  if (!catalog.settings.enabled) {
    return warningPanel({ category: "economy", title: text.view.title, description: text.view.closed });
  }

  const selling = onSale(catalog.items, now);
  const visible = selling.filter((item) => matches(item, filter));
  const pages = Math.max(1, Math.ceil(visible.length / SHOP_PAGE_SIZE));
  const current = Math.min(Math.max(1, Math.floor(page)), pages);
  const slice = visible.slice((current - 1) * SHOP_PAGE_SIZE, current * SHOP_PAGE_SIZE);
  const categories = catalog.categories.filter((category) => selling.some((item) => item.categoryId === category.id));
  const hasUncategorized = selling.some((item) => item.categoryId === null);
  const rows = [];

  if (categories.length > 0) {
    rows.push(
      selectRow({
        id: encodeId("sh", "cat", ownerId),
        placeholder: text.view.categoryPlaceholder,
        options: [
          { label: text.categoryAll, value: "all", selected: filter === "all" },
          ...categories.map((category) => ({ label: category.name.slice(0, 100), value: category.id, selected: filter === category.id })),
          ...(hasUncategorized ? [{ label: text.categoryNone, value: "none", selected: filter === "none" }] : []),
        ].slice(0, 25),
      }),
    );
  }

  if (slice.length > 0) {
    rows.push(
      selectRow({
        id: encodeId("sh", "pick", ownerId),
        placeholder: text.view.pickPlaceholder,
        options: slice.map((item) => ({
          label: itemLabel(item).slice(0, 100),
          value: item.id,
          description: formatCoins(item.price, currency),
        })),
      }),
    );
  }

  if (pages > 1) {
    rows.push(
      buttonRow(
        button({ id: encodeId("sh", "page", ownerId, filter, current - 1), label: messages.controls.previous, disabled: current <= 1 }),
        button({ id: encodeId("sh", "page", ownerId, filter, current + 1), label: messages.controls.next, disabled: current >= pages }),
      ),
    );
  }

  return createPanel({
    category: "economy",
    title: text.view.title,
    description: slice.length > 0 ? slice.map((item) => itemLine(item, currency)).join("\n\n") : text.view.empty,
    footer: text.view.footer(current, pages, formatCoins(account.wallet, currency)),
    rows,
  });
}

/** Le détail d'un article avec ses conditions, et les boutons pour l'acheter. */
export async function buildItemPanel(context: HandlerContext, guildId: string, ownerId: string, itemId: string): Promise<Panel> {
  const text = messages.shop;
  const now = new Date();
  const [item, settings, account, { currencyName: currency }] = await Promise.all([
    context.shopService.item(guildId, itemId),
    context.shopService.settings(guildId),
    context.economyService.getAccount(guildId, ownerId),
    context.guildService.settings(guildId),
  ]);
  const back = button({ id: encodeId("sh", "page", ownerId, "all", 1), label: text.detail.back });

  if (!item || item.archivedAt) {
    return warningPanel({
      category: "economy",
      title: text.errors.notFoundTitle,
      description: text.errors.notFound,
      rows: [buttonRow(back)],
    });
  }

  const available = onSale([item], now).length > 0 && settings.enabled && (item.stock === null || item.stock > 0);
  const facts = [
    text.detail.price(formatCoins(item.price, currency)),
    text.kinds[item.kind],
    item.stock !== null ? (item.stock > 0 ? text.detail.stock(item.stock) : text.detail.soldOut) : null,
    item.maxPerMember !== null ? text.detail.limit(item.maxPerMember) : null,
    item.availableUntil ? text.detail.endsAt(discordTime(item.availableUntil, "R")) : null,
  ].filter((fact): fact is string => fact !== null);
  const conditions = [
    item.requiredRoleId ? text.detail.requires.role(roleMention(item.requiredRoleId)) : null,
    item.requiredDays !== null ? text.detail.requires.days(item.requiredDays) : null,
    item.requiredItemId ? text.detail.requires.item((await context.shopService.item(guildId, item.requiredItemId))?.name ?? "?") : null,
    item.transferable ? text.detail.transferable : null,
    item.sellable ? text.detail.sellable(settings.resalePercent) : null,
  ].filter((fact): fact is string => fact !== null);

  return createPanel({
    category: "economy",
    title: itemLabel(item),
    description: [
      item.description || null,
      describeEffect(item.effect, currency),
      facts.join("  ·  "),
      ...conditions.map((line) => `-# ${line}`),
    ]
      .filter((line): line is string => line !== null)
      .join("\n"),
    ...(item.imageUrl ? { thumbnail: item.imageUrl } : {}),
    footer: text.view.footer(1, 1, formatCoins(account.wallet, currency)).replace("Page 1/1 · ", ""),
    rows: [
      buttonRow(
        button({
          id: encodeId("sh", "buy", ownerId, item.id, 1),
          label: text.detail.buy,
          intent: "success",
          disabled: !available || item.price > account.wallet,
        }),
        ...(isStackable(item)
          ? [button({ id: encodeId("sh", "many", ownerId, item.id), label: text.detail.buyMany, disabled: !available })]
          : []),
        back,
      ),
    ],
  });
}
