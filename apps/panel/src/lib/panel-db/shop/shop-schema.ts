/** Shapes returned by the `panel_shop*` functions, and their validation (no I/O). */

export const ITEM_KINDS = ["role", "boost", "object", "consumable"] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

export const BOOST_TARGETS = ["work", "daily", "interest"] as const;
export type BoostTarget = (typeof BOOST_TARGETS)[number];

/** What an item does when applied: at purchase for a role or a boost, on use for a consumable. */
export type ItemEffect =
  | Readonly<{ type: "none" }>
  | Readonly<{ type: "role"; roleId: string; durationSeconds: number | null }>
  | Readonly<{ type: "boost"; targets: readonly BoostTarget[]; percent: number; durationSeconds: number }>
  | Readonly<{ type: "money"; min: number; max: number }>
  | Readonly<{ type: "work_reset" }>
  | Readonly<{ type: "tax_shield"; durationSeconds: number }>;

/** The limits the database enforces; the forms use the same ones. */
export const SHOP_LIMITS = {
  nameMax: 60,
  descriptionMax: 300,
  iconMax: 16,
  urlMax: 300,
  categoryMax: 40,
  priceMax: 1_000_000_000,
  stockMax: 1_000_000,
  requiredDaysMax: 3650,
  durationMin: 60,
  durationMax: 31_536_000,
  boostPercentMin: 101,
  boostPercentMax: 1000,
  giveMax: 1000,
} as const;

export type ShopItem = Readonly<{
  id: string;
  categoryId: string | null;
  name: string;
  description: string;
  icon: string | null;
  imageUrl: string | null;
  kind: ItemKind;
  price: number;
  effect: ItemEffect;
  /** Copies left for the whole server; `null` = unlimited. */
  stock: number | null;
  maxPerMember: number | null;
  availableFrom: string | null;
  availableUntil: string | null;
  requiredRoleId: string | null;
  requiredDays: number | null;
  requiredItemId: string | null;
  transferable: boolean;
  sellable: boolean;
  /** Hidden items stay in the catalogue below but are not sold. */
  active: boolean;
  position: number;
  /** Units bought and not refunded, and what they brought in. */
  unitsSold: number;
  revenue: number;
  /** Members holding at least one copy. */
  owners: number;
}>;

export type ShopCategory = Readonly<{ id: string; name: string; position: number; items: number }>;

export type ShopSettings = Readonly<{ enabled: boolean; resalePercent: number; boostMaxPercent: number }>;

export type Shop = Readonly<{
  generatedAt: string;
  currencyName: string;
  settings: ShopSettings;
  categories: readonly ShopCategory[];
  items: readonly ShopItem[];
}>;

export type ShopSales = Readonly<{
  generatedAt: string;
  days: number;
  revenue: number;
  orders: number;
  units: number;
  refunds: number;
  /** One point per UTC day, oldest first. */
  daily: ReadonlyArray<Readonly<{ day: string; revenue: number; orders: number }>>;
  top: ReadonlyArray<Readonly<{ itemId: string; name: string; units: number; revenue: number }>>;
  recent: ReadonlyArray<
    Readonly<{
      id: string;
      memberId: string;
      name: string | null;
      itemName: string;
      quantity: number;
      total: number;
      createdAt: string;
      refunded: boolean;
    }>
  >;
}>;

export type ShopMemberHit = Readonly<{ memberId: string; name: string | null; avatar: string | null; units: number }>;

export type ShopMember = Readonly<{
  memberId: string;
  name: string | null;
  avatar: string | null;
  stacks: ReadonlyArray<
    Readonly<{ itemId: string; name: string; icon: string | null; kind: ItemKind; quantity: number; archived: boolean }>
  >;
  effects: ReadonlyArray<Readonly<{ kind: string; percent: number; expiresAt: string }>>;
  roleGrants: ReadonlyArray<Readonly<{ roleId: string; expiresAt: string }>>;
}>;

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const isInt = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value);
const isCount = (value: unknown): value is number => isInt(value) && value >= 0;
const isString = (value: unknown): value is string => typeof value === "string";
const orNull = <T>(value: unknown, is: (v: unknown) => v is T): T | null | undefined =>
  value === null || value === undefined ? null : is(value) ? value : undefined;

/** The effect JSON the database stores (keys as the bot writes them); `null` for anything else. */
export function parseEffect(value: unknown): ItemEffect | null {
  if (!isObject(value)) return null;

  switch (value.type) {
    case "none":
    case "work_reset":
      return { type: value.type };
    case "role":
      return isString(value.roleId) && /^\d{5,25}$/.test(value.roleId) && (value.durationSeconds === null || isInt(value.durationSeconds))
        ? { type: "role", roleId: value.roleId, durationSeconds: value.durationSeconds as number | null }
        : null;
    case "boost": {
      const targets = Array.isArray(value.targets) ? value.targets : null;

      return targets &&
        targets.length > 0 &&
        targets.every((target) => BOOST_TARGETS.includes(target as BoostTarget)) &&
        isInt(value.percent) &&
        isInt(value.durationSeconds)
        ? { type: "boost", targets: targets as BoostTarget[], percent: value.percent, durationSeconds: value.durationSeconds }
        : null;
    }
    case "money":
      return isInt(value.min) && isInt(value.max) ? { type: "money", min: value.min, max: value.max } : null;
    case "tax_shield":
      return isInt(value.durationSeconds) ? { type: "tax_shield", durationSeconds: value.durationSeconds } : null;
    default:
      return null;
  }
}

function parseItem(value: unknown): ShopItem | null {
  if (!isObject(value)) return null;

  const v = value;
  const effect = parseEffect(v.effect);
  const categoryId = orNull(v.category_id, isString);
  const icon = orNull(v.icon, isString);
  const imageUrl = orNull(v.image_url, isString);
  const stock = orNull(v.stock, isCount);
  const maxPerMember = orNull(v.max_per_member, isCount);
  const from = orNull(v.available_from, isString);
  const until = orNull(v.available_until, isString);
  const requiredRoleId = orNull(v.required_role_id, isString);
  const requiredDays = orNull(v.required_days, isCount);
  const requiredItemId = orNull(v.required_item_id, isString);

  if (
    !isString(v.id) ||
    !isString(v.name) ||
    !isString(v.description) ||
    !ITEM_KINDS.includes(v.kind as ItemKind) ||
    !isCount(v.price) ||
    !effect ||
    !isCount(v.position) ||
    !isCount(v.units_sold) ||
    !isCount(v.revenue) ||
    !isCount(v.owners) ||
    typeof v.transferable !== "boolean" ||
    typeof v.sellable !== "boolean" ||
    typeof v.active !== "boolean" ||
    [categoryId, icon, imageUrl, stock, maxPerMember, from, until, requiredRoleId, requiredDays, requiredItemId].includes(
      undefined as never,
    )
  ) {
    return null;
  }

  return {
    id: v.id,
    categoryId: categoryId as string | null,
    name: v.name,
    description: v.description,
    icon: icon as string | null,
    imageUrl: imageUrl as string | null,
    kind: v.kind as ItemKind,
    price: v.price,
    effect,
    stock: stock as number | null,
    maxPerMember: maxPerMember as number | null,
    availableFrom: from as string | null,
    availableUntil: until as string | null,
    requiredRoleId: requiredRoleId as string | null,
    requiredDays: requiredDays as number | null,
    requiredItemId: requiredItemId as string | null,
    transferable: v.transferable,
    sellable: v.sellable,
    active: v.active,
    position: v.position,
    unitsSold: v.units_sold,
    revenue: v.revenue,
    owners: v.owners,
  };
}

function parseList<T>(value: unknown, parse: (item: unknown) => T | null): T[] | null {
  if (!Array.isArray(value)) return null;

  const items: T[] = [];

  for (const entry of value) {
    const parsed = parse(entry);

    if (parsed === null) return null;

    items.push(parsed);
  }

  return items;
}

function parseCategory(value: unknown): ShopCategory | null {
  return isObject(value) && isString(value.id) && isString(value.name) && isCount(value.position) && isCount(value.items)
    ? { id: value.id, name: value.name, position: value.position, items: value.items }
    : null;
}

/** Validates the JSON of `panel_shop` and of every function that returns the shop; `null` for any other shape. */
export function parseShop(value: unknown): Shop | null {
  if (
    !isObject(value) ||
    !isString(value.generated_at) ||
    !isString(value.currency_name) ||
    !value.currency_name.trim() ||
    !isObject(value.settings)
  ) {
    return null;
  }

  const s = value.settings;
  const categories = parseList(value.categories, parseCategory);
  const items = parseList(value.items, parseItem);

  if (
    !categories ||
    !items ||
    typeof s.enabled !== "boolean" ||
    !isInt(s.resale_percent) ||
    s.resale_percent < 0 ||
    s.resale_percent > 100 ||
    !isInt(s.boost_max_percent) ||
    s.boost_max_percent < 100 ||
    s.boost_max_percent > 1000
  ) {
    return null;
  }

  return {
    generatedAt: value.generated_at,
    currencyName: value.currency_name,
    settings: { enabled: s.enabled, resalePercent: s.resale_percent, boostMaxPercent: s.boost_max_percent },
    categories,
    items,
  };
}

/** Validates the JSON of `panel_shop_sales`. */
export function parseShopSales(value: unknown): ShopSales | null {
  if (
    !isObject(value) ||
    !isString(value.generated_at) ||
    !isCount(value.days) ||
    !isCount(value.revenue) ||
    !isCount(value.orders) ||
    !isCount(value.units) ||
    !isCount(value.refunds)
  ) {
    return null;
  }

  const daily = parseList(value.daily, (entry) =>
    isObject(entry) && isString(entry.day) && isCount(entry.revenue) && isCount(entry.orders)
      ? { day: entry.day, revenue: entry.revenue, orders: entry.orders }
      : null,
  );
  const top = parseList(value.top, (entry) =>
    isObject(entry) && isString(entry.item_id) && isString(entry.name) && isCount(entry.units) && isCount(entry.revenue)
      ? { itemId: entry.item_id, name: entry.name, units: entry.units, revenue: entry.revenue }
      : null,
  );
  const recent = parseList(value.recent, (entry) => {
    const name = isObject(entry) ? orNull(entry.name, isString) : undefined;

    return isObject(entry) &&
      isString(entry.id) &&
      isString(entry.member_id) &&
      name !== undefined &&
      isString(entry.item_name) &&
      isCount(entry.quantity) &&
      isCount(entry.total) &&
      isString(entry.created_at) &&
      typeof entry.refunded === "boolean"
      ? {
          id: entry.id,
          memberId: entry.member_id,
          name,
          itemName: entry.item_name,
          quantity: entry.quantity,
          total: entry.total,
          createdAt: entry.created_at,
          refunded: entry.refunded,
        }
      : null;
  });

  return daily && top && recent
    ? {
        generatedAt: value.generated_at,
        days: value.days,
        revenue: value.revenue,
        orders: value.orders,
        units: value.units,
        refunds: value.refunds,
        daily,
        top,
        recent,
      }
    : null;
}

/** Validates the JSON of `panel_shop_members`. */
export function parseShopMembers(value: unknown): ShopMemberHit[] | null {
  return parseList(value, (entry) => {
    const name = isObject(entry) ? orNull(entry.name, isString) : undefined;
    const avatar = isObject(entry) ? orNull(entry.avatar, isString) : undefined;

    return isObject(entry) && isString(entry.member_id) && name !== undefined && avatar !== undefined && isCount(entry.units)
      ? { memberId: entry.member_id, name, avatar, units: entry.units }
      : null;
  });
}

/** Validates the JSON of `panel_shop_member` and `panel_set_shop_inventory`. */
export function parseShopMember(value: unknown): ShopMember | null {
  if (!isObject(value) || !isString(value.member_id)) return null;

  const name = orNull(value.name, isString);
  const avatar = orNull(value.avatar, isString);
  const stacks = parseList(value.stacks, (entry) =>
    isObject(entry) &&
    isString(entry.item_id) &&
    isString(entry.name) &&
    ITEM_KINDS.includes(entry.kind as ItemKind) &&
    isCount(entry.quantity) &&
    typeof entry.archived === "boolean" &&
    orNull(entry.icon, isString) !== undefined
      ? {
          itemId: entry.item_id,
          name: entry.name,
          icon: (entry.icon ?? null) as string | null,
          kind: entry.kind as ItemKind,
          quantity: entry.quantity,
          archived: entry.archived,
        }
      : null,
  );
  const effects = parseList(value.effects, (entry) =>
    isObject(entry) && isString(entry.kind) && isCount(entry.percent) && isString(entry.expires_at)
      ? { kind: entry.kind, percent: entry.percent, expiresAt: entry.expires_at }
      : null,
  );
  const roleGrants = parseList(value.role_grants, (entry) =>
    isObject(entry) && isString(entry.role_id) && isString(entry.expires_at)
      ? { roleId: entry.role_id, expiresAt: entry.expires_at }
      : null,
  );

  return name !== undefined && avatar !== undefined && stacks && effects && roleGrants
    ? { memberId: value.member_id, name, avatar, stacks, effects, roleGrants }
    : null;
}

/** The fields an administrator sets on an item; the database validates them again. */
export type ItemInput = Readonly<{
  id?: string;
  name: string;
  description: string;
  icon: string | null;
  imageUrl: string | null;
  categoryId: string | null;
  kind: ItemKind;
  price: number;
  effect: ItemEffect;
  stock: number | null;
  maxPerMember: number | null;
  availableFrom: string | null;
  availableUntil: string | null;
  requiredRoleId: string | null;
  requiredDays: number | null;
  requiredItemId: string | null;
  transferable: boolean;
  sellable: boolean;
  active: boolean;
}>;

/** An item as the JSON `panel_set_shop_item` reads. */
export function itemToJson(item: ItemInput): Record<string, unknown> {
  return {
    ...(item.id ? { id: item.id } : {}),
    name: item.name,
    description: item.description,
    icon: item.icon,
    image_url: item.imageUrl,
    category_id: item.categoryId,
    kind: item.kind,
    price: item.price,
    effect: item.effect,
    stock: item.stock,
    max_per_member: item.maxPerMember,
    available_from: item.availableFrom,
    available_until: item.availableUntil,
    required_role_id: item.requiredRoleId,
    required_days: item.requiredDays,
    required_item_id: item.requiredItemId,
    transferable: item.transferable,
    sellable: item.sellable,
    active: item.active,
  };
}

/** Why an item input is refused, or `null` when it is fine. Mirrors the database so the form can say it early. */
export function itemProblem(item: ItemInput): string | null {
  const text = (value: string | null) => value?.trim() ?? "";

  if (!text(item.name) || text(item.name).length > SHOP_LIMITS.nameMax) return `Name: 1 to ${SHOP_LIMITS.nameMax} characters.`;
  if (text(item.description).length > SHOP_LIMITS.descriptionMax) return `Description: ${SHOP_LIMITS.descriptionMax} characters at most.`;
  if (text(item.icon).length > SHOP_LIMITS.iconMax) return `Icon: ${SHOP_LIMITS.iconMax} characters at most.`;
  if (text(item.imageUrl) && (!text(item.imageUrl).startsWith("https://") || text(item.imageUrl).length > SHOP_LIMITS.urlMax))
    return "Image: an https:// link.";
  if (!isInt(item.price) || item.price < 1 || item.price > SHOP_LIMITS.priceMax)
    return `Price: 1 to ${SHOP_LIMITS.priceMax.toLocaleString("en-US")}.`;
  if (item.stock !== null && (!isInt(item.stock) || item.stock < 0 || item.stock > SHOP_LIMITS.stockMax))
    return "Stock: 0 or more, or unlimited.";
  if (item.maxPerMember !== null && (!isInt(item.maxPerMember) || item.maxPerMember < 1)) return "Per-member limit: 1 or more, or none.";
  if (item.requiredDays !== null && (!isInt(item.requiredDays) || item.requiredDays < 1 || item.requiredDays > SHOP_LIMITS.requiredDaysMax))
    return "Seniority: 1 to 3650 days.";
  if (item.requiredRoleId && !/^\d{5,25}$/.test(item.requiredRoleId)) return "Required role: a Discord role id (digits).";
  if (item.availableFrom && item.availableUntil && Date.parse(item.availableFrom) >= Date.parse(item.availableUntil))
    return "The sale must end after it starts.";

  const duration = (seconds: number | null, optional = false) =>
    seconds === null ? optional : isInt(seconds) && seconds >= SHOP_LIMITS.durationMin && seconds <= SHOP_LIMITS.durationMax;
  const { effect } = item;

  switch (effect.type) {
    case "role":
      if (item.kind !== "role" && item.kind !== "consumable") return "This effect does not fit the item type.";
      if (!/^\d{5,25}$/.test(effect.roleId)) return "Role: a Discord role id (digits).";
      return duration(effect.durationSeconds, true) ? null : "Role duration: 1 minute to 1 year, or permanent.";
    case "boost":
      if (item.kind !== "boost" && item.kind !== "consumable") return "This effect does not fit the item type.";
      if (effect.targets.length === 0) return "Boost: pick at least one income.";
      if (!isInt(effect.percent) || effect.percent < SHOP_LIMITS.boostPercentMin || effect.percent > SHOP_LIMITS.boostPercentMax)
        return "Boost: ×1.01 to ×10.";
      return duration(effect.durationSeconds) ? null : "Boost duration: 1 minute to 1 year.";
    case "money":
      if (item.kind !== "consumable") return "This effect does not fit the item type.";
      return isInt(effect.min) && isInt(effect.max) && effect.min >= 1 && effect.max >= effect.min && effect.max <= SHOP_LIMITS.priceMax
        ? null
        : "Chest: the minimum is at least 1 and the maximum is not below it.";
    case "tax_shield":
      if (item.kind !== "consumable") return "This effect does not fit the item type.";
      return duration(effect.durationSeconds) ? null : "Shield duration: 1 minute to 1 year.";
    case "work_reset":
      return item.kind === "consumable" ? null : "This effect does not fit the item type.";
    case "none":
      return item.kind === "object" ? null : "This item needs an effect.";
  }
}
