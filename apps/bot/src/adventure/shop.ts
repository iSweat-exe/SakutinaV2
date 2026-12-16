import { isAvailable } from "@/domain/shop/shop-rules.ts";
import type { Handlers } from "./context.ts";

/** Shop and inventory: `ShopService` with the member's Discord context, as `/shop` and `/player` do. */
export const shopHandlers: Pick<Handlers, "shop" | "shop_buy" | "inventory" | "inventory_use" | "inventory_sell"> = {
  async shop({ deps, guildId, now }) {
    const catalog = await deps.shop.catalog(guildId);
    const categories = new Map(catalog.categories.map((category) => [category.id, category.name]));

    return {
      open: catalog.settings.enabled,
      items: catalog.items
        .filter((item) => isAvailable(item, now))
        .map((item) => ({
          id: item.id,
          name: item.name,
          icon: item.icon,
          description: item.description,
          kind: item.kind,
          price: item.price,
          stock: item.stock,
          maxPerMember: item.maxPerMember,
          category: item.categoryId ? (categories.get(item.categoryId) ?? null) : null,
        })),
    };
  },

  async shop_buy({ deps, guildId, memberId, key }, action) {
    const member = await deps.memberContext(guildId, memberId);
    const result = await deps.shop.buy(guildId, memberId, action.itemId, action.quantity, member, key("shop:buy", action.requestId));

    if (result.replayed) {
      return { itemId: action.itemId, name: "", quantity: action.quantity, total: 0, replayed: true };
    }

    // The shop-buys quest and achievement counter, noted like the command does.
    deps.progress.note(guildId, memberId, "shop_buys", action.quantity);

    return { itemId: result.item.id, name: result.item.name, quantity: result.purchase.quantity, total: result.total, replayed: false };
  },

  async inventory({ deps, guildId, memberId }) {
    const [inventory, settings] = await Promise.all([deps.shop.inventory(guildId, memberId), deps.shop.settings(guildId)]);

    return {
      items: inventory.stacks.map(({ item, quantity }) => ({
        id: item.id,
        name: item.name,
        icon: item.icon,
        description: item.description,
        quantity,
        usable: item.effect.type !== "none",
        sellable: item.sellable,
      })),
      effects: inventory.effects.map((effect) => ({ kind: effect.kind, percent: effect.percent, expiresAt: effect.expiresAt.getTime() })),
      resalePercent: settings.resalePercent,
    };
  },

  async inventory_use({ deps, guildId, memberId, key }, action) {
    const result = await deps.shop.use(guildId, memberId, action.itemId, key("shop:use", action.requestId));

    if (result.replayed) {
      return { itemId: action.itemId, name: "", money: 0, replayed: true };
    }

    return { itemId: result.item.id, name: result.item.name, money: result.money, replayed: false };
  },

  async inventory_sell({ deps, guildId, memberId, key }, action) {
    const result = await deps.shop.sell(guildId, memberId, action.itemId, action.quantity, key("shop:sell", action.requestId));

    if (result.replayed) {
      return { itemId: action.itemId, name: "", quantity: action.quantity, total: 0, replayed: true };
    }

    return { itemId: result.item.id, name: result.item.name, quantity: result.quantity, total: result.payout, replayed: false };
  },
};
