import "server-only";
import { callGuildFunction } from "../rpc";
import {
  itemToJson,
  parseShop,
  parseShopMember,
  parseShopMembers,
  parseShopSales,
  type ItemInput,
  type Shop,
  type ShopMember,
  type ShopMemberHit,
  type ShopSales,
  type ShopSettings,
} from "./shop-schema";

/**
 * The shop of one server, with the signed-in user's session. Throws PanelForbiddenError / PanelDataError. Every write
 * below is checked by the database (the caller manages the server, every value is in range, an invalid one raises
 * "invalid …") and logged in the audit trail with its author; each returns the shop as it is now.
 */
export const getShop = (guildId: string): Promise<Shop> => callGuildFunction("panel_shop", guildId, {}, parseShop);

export const getShopSales = (guildId: string, days: number): Promise<ShopSales> =>
  callGuildFunction("panel_shop_sales", guildId, { p_days: days }, parseShopSales);

export const searchShopMembers = (guildId: string, query: string): Promise<ShopMemberHit[]> =>
  callGuildFunction("panel_shop_members", guildId, { p_query: query }, parseShopMembers);

export const getShopMember = (guildId: string, memberId: string): Promise<ShopMember> =>
  callGuildFunction("panel_shop_member", guildId, { p_member_id: memberId }, parseShopMember);

export const setShopSettings = (guildId: string, change: Partial<ShopSettings>): Promise<Shop> =>
  callGuildFunction(
    "panel_set_shop_settings",
    guildId,
    {
      ...(change.enabled !== undefined ? { p_enabled: change.enabled } : {}),
      ...(change.resalePercent !== undefined ? { p_resale_percent: change.resalePercent } : {}),
      ...(change.boostMaxPercent !== undefined ? { p_boost_max_percent: change.boostMaxPercent } : {}),
    },
    parseShop,
  );

/** Creates (no id), renames or deletes (`remove`) a category; deleting one keeps its items, now without a category. */
export const setShopCategory = (guildId: string, category: Readonly<{ id?: string; name?: string; remove?: boolean }>): Promise<Shop> =>
  callGuildFunction(
    "panel_set_shop_category",
    guildId,
    {
      ...(category.id ? { p_category_id: category.id } : {}),
      ...(category.name !== undefined ? { p_name: category.name } : {}),
      ...(category.remove ? { p_delete: true } : {}),
    },
    parseShop,
  );

/** Creates an item, or updates it when `item.id` is set. */
export const saveShopItem = (guildId: string, item: ItemInput): Promise<Shop> =>
  callGuildFunction("panel_set_shop_item", guildId, { p_item: itemToJson(item) }, parseShop);

/** Hides or shows an item (`active`), or archives it for good: members who own it keep it. */
export const setShopItemState = (
  guildId: string,
  itemId: string,
  state: Readonly<{ active?: boolean; archive?: boolean }>,
): Promise<Shop> =>
  callGuildFunction(
    "panel_set_shop_item_state",
    guildId,
    {
      p_item_id: itemId,
      ...(state.active !== undefined ? { p_active: state.active } : {}),
      ...(state.archive ? { p_archive: true } : {}),
    },
    parseShop,
  );

/** Gives (positive) or takes (negative) copies of an object or consumable, with no payment. Returns the member's inventory. */
export const adjustShopInventory = (guildId: string, memberId: string, itemId: string, delta: number): Promise<ShopMember> =>
  callGuildFunction("panel_set_shop_inventory", guildId, { p_member_id: memberId, p_item_id: itemId, p_delta: delta }, parseShopMember);
