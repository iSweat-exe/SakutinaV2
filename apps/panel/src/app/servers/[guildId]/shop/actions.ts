"use server";

import { guildIdOrNotFound } from "@/lib/guild-id";
import { PanelDataError, PanelForbiddenError } from "@/lib/panel-db/errors";
import {
  adjustShopInventory,
  getShopMember,
  getShopSales,
  saveShopItem,
  searchShopMembers,
  setShopCategory,
  setShopItemState,
  setShopSettings,
} from "@/lib/panel-db/shop/shop";
import {
  itemProblem,
  SHOP_LIMITS,
  type ItemInput,
  type Shop,
  type ShopMember,
  type ShopMemberHit,
  type ShopSales,
  type ShopSettings,
} from "@/lib/panel-db/shop/shop-schema";

/** What every shop action answers: the new data, or why not. `message` is ready to show. */
export type ShopResult<T> =
  Readonly<{ ok: true; data: T }> | Readonly<{ ok: false; error: "forbidden" | "invalid" | "unavailable"; message: string }>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MEMBER = /^[0-9A-Za-z_-]{1,32}$/;

const invalid = (message: string): ShopResult<never> => ({ ok: false, error: "invalid", message });

/** What the database says when it refuses a value, in words for the administrator. */
const REASONS: ReadonlyArray<readonly [RegExp, string]> = [
  [/not owned/, "That member does not have that many copies."],
  [/too many/, "That would give the member more than 1,000,000 copies."],
  [/unknown member/, "That member is not known to the bot on this server yet."],
  [/already exists/, "A category with that name already exists."],
  [/unknown item/, "That item no longer exists. Reload the page."],
  [/invalid item: kind/, "Pick an item type."],
  [/invalid item: name/, "The name must be 1 to 60 characters."],
  [/invalid item: price/, "The price must be a whole number from 1 to 1,000,000,000."],
  [/invalid item: effect/, "The effect does not fit this item type."],
  [/invalid item: role/, "The role must be a Discord role id."],
  [/invalid item: (duration|percent|targets|money)/, "The effect settings are out of range."],
  [/invalid item: window/, "The sale must end after it starts."],
  [/invalid item: (category|required_item)/, "That category or required item no longer exists."],
  [/invalid item/, "One of the item's fields is out of range. Check it and try again."],
];

async function run<T>(work: () => Promise<T>): Promise<ShopResult<T>> {
  try {
    return { ok: true, data: await work() };
  } catch (error) {
    if (error instanceof PanelForbiddenError) {
      return { ok: false, error: "forbidden", message: "Your Discord account cannot change this server's shop." };
    }

    if (error instanceof PanelDataError && /invalid/.test(error.message)) {
      return invalid(REASONS.find(([pattern]) => pattern.test(error.message))?.[1] ?? "That value is out of range.");
    }

    return { ok: false, error: "unavailable", message: "The change could not be saved right now. Try again in a moment." };
  }
}

const isInt = (value: unknown, min: number, max: number) =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;

/** Saves the shop settings (only the given fields change). */
export async function saveShopSettings(guildId: string, change: Partial<ShopSettings>): Promise<ShopResult<Shop>> {
  const id = guildIdOrNotFound(guildId);
  const { enabled, resalePercent, boostMaxPercent } = change ?? {};

  if (
    (enabled === undefined && resalePercent === undefined && boostMaxPercent === undefined) ||
    (enabled !== undefined && typeof enabled !== "boolean") ||
    (resalePercent !== undefined && !isInt(resalePercent, 0, 100)) ||
    (boostMaxPercent !== undefined && !isInt(boostMaxPercent, 100, 1000))
  ) {
    return invalid("That value is out of range.");
  }

  return run(() => setShopSettings(id, { enabled, resalePercent, boostMaxPercent }));
}

/** Creates, renames or deletes a category. */
export async function saveShopCategory(
  guildId: string,
  category: Readonly<{ id?: string; name?: string; remove?: boolean }>,
): Promise<ShopResult<Shop>> {
  const id = guildIdOrNotFound(guildId);
  const { id: categoryId, name, remove } = category ?? {};

  if (
    (categoryId !== undefined && !UUID.test(categoryId)) ||
    (remove ? categoryId === undefined : typeof name !== "string" || !name.trim() || name.trim().length > SHOP_LIMITS.categoryMax)
  ) {
    return invalid(`A category name is 1 to ${SHOP_LIMITS.categoryMax} characters.`);
  }

  return run(() => setShopCategory(id, { id: categoryId, name: name?.trim(), remove: remove === true }));
}

/** Creates an item, or updates it when `item.id` is set. */
export async function saveItem(guildId: string, item: ItemInput): Promise<ShopResult<Shop>> {
  const id = guildIdOrNotFound(guildId);

  if (typeof item !== "object" || item === null || (item.id !== undefined && !UUID.test(item.id))) {
    return invalid("That item is not valid.");
  }

  const problem = itemProblem(item);

  return problem ? invalid(problem) : run(() => saveShopItem(id, item));
}

/** Hides or shows an item, or archives it. */
export async function changeItemState(
  guildId: string,
  itemId: string,
  state: Readonly<{ active?: boolean; archive?: boolean }>,
): Promise<ShopResult<Shop>> {
  const id = guildIdOrNotFound(guildId);

  if (
    !UUID.test(itemId) ||
    (state?.active === undefined && state?.archive !== true) ||
    (state.active !== undefined && typeof state.active !== "boolean")
  ) {
    return invalid("That item is not valid.");
  }

  return run(() => setShopItemState(id, itemId, { active: state.active, archive: state.archive === true }));
}

/** Sales of the last `days` days (1 to 90). */
export async function loadSales(guildId: string, days: number): Promise<ShopResult<ShopSales>> {
  const id = guildIdOrNotFound(guildId);

  return isInt(days, 1, 90) ? run(() => getShopSales(id, days)) : invalid("Pick a period from 1 to 90 days.");
}

/** Members matching a name (or exact id), or the biggest holders when the search is empty. */
export async function findMembers(guildId: string, query: string): Promise<ShopResult<ShopMemberHit[]>> {
  const id = guildIdOrNotFound(guildId);

  return typeof query === "string" && query.length <= 64
    ? run(() => searchShopMembers(id, query.trim()))
    : invalid("That search is too long.");
}

/** One member's inventory. */
export async function loadMember(guildId: string, memberId: string): Promise<ShopResult<ShopMember>> {
  const id = guildIdOrNotFound(guildId);

  return MEMBER.test(memberId ?? "") ? run(() => getShopMember(id, memberId)) : invalid("That member id is not valid.");
}

/** Gives (positive) or takes (negative) copies of an item to or from a member. */
export async function changeInventory(guildId: string, memberId: string, itemId: string, delta: number): Promise<ShopResult<ShopMember>> {
  const id = guildIdOrNotFound(guildId);

  if (
    !MEMBER.test(memberId ?? "") ||
    !UUID.test(itemId ?? "") ||
    !Number.isSafeInteger(delta) ||
    delta === 0 ||
    Math.abs(delta) > SHOP_LIMITS.giveMax
  ) {
    return invalid(`Pick a quantity from 1 to ${SHOP_LIMITS.giveMax}.`);
  }

  return run(() => adjustShopInventory(id, memberId, itemId, delta));
}
