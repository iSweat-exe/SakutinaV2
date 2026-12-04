import { bigint, boolean, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

/** Réglages de la boutique d'un serveur. */
export const shopSettings = pgTable("shop_settings", {
  guildId: text("guild_id").primaryKey(),
  enabled: boolean("enabled").notNull().default(true),
  resalePercent: integer("resale_percent").notNull().default(50),
  boostMaxPercent: integer("boost_max_percent").notNull().default(200),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const shopCategory = pgTable(
  "shop_category",
  {
    id: uuid("id").primaryKey(),
    guildId: text("guild_id").notNull(),
    name: text("name").notNull(),
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("shop_category_guild_idx").on(table.guildId)],
);

export const shopItem = pgTable(
  "shop_item",
  {
    id: uuid("id").primaryKey(),
    guildId: text("guild_id").notNull(),
    categoryId: uuid("category_id"),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    icon: text("icon"),
    imageUrl: text("image_url"),
    kind: text("kind").notNull(),
    price: bigint("price", { mode: "number" }).notNull(),
    effect: jsonb("effect").notNull().default({ type: "none" }),
    stock: integer("stock"),
    maxPerMember: integer("max_per_member"),
    availableFrom: timestamp("available_from", { withTimezone: true }),
    availableUntil: timestamp("available_until", { withTimezone: true }),
    requiredRoleId: text("required_role_id"),
    requiredDays: integer("required_days"),
    requiredItemId: uuid("required_item_id"),
    transferable: boolean("transferable").notNull().default(false),
    sellable: boolean("sellable").notNull().default(false),
    active: boolean("active").notNull().default(true),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("shop_item_guild_idx").on(table.guildId, table.archivedAt, table.position)],
);

export const shopInventory = pgTable(
  "shop_inventory",
  {
    guildId: text("guild_id").notNull(),
    memberId: text("member_id").notNull(),
    itemId: uuid("item_id").notNull(),
    quantity: integer("quantity").notNull(),
    acquiredAt: timestamp("acquired_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.guildId, table.memberId, table.itemId] })],
);

export const shopPurchase = pgTable(
  "shop_purchase",
  {
    id: uuid("id").primaryKey(),
    guildId: text("guild_id").notNull(),
    memberId: text("member_id").notNull(),
    itemId: uuid("item_id").notNull(),
    itemName: text("item_name").notNull(),
    kind: text("kind").notNull(),
    quantity: integer("quantity").notNull(),
    unitPrice: bigint("unit_price", { mode: "number" }).notNull(),
    total: bigint("total", { mode: "number" }).notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    refundedAt: timestamp("refunded_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("shop_purchase_key_idx").on(table.guildId, table.idempotencyKey),
    index("shop_purchase_member_idx").on(table.guildId, table.memberId, table.itemId),
  ],
);

/** Boosts d'argent et bouclier d'impôt actifs d'un membre. */
export const memberEffect = pgTable(
  "member_effect",
  {
    guildId: text("guild_id").notNull(),
    memberId: text("member_id").notNull(),
    kind: text("kind").notNull(),
    percent: integer("percent").notNull().default(100),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.guildId, table.memberId, table.kind] })],
);

/** Rôles temporaires vendus par la boutique, à retirer à l'échéance. */
export const shopRoleGrant = pgTable(
  "shop_role_grant",
  {
    id: uuid("id").primaryKey(),
    guildId: text("guild_id").notNull(),
    memberId: text("member_id").notNull(),
    roleId: text("role_id").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("shop_role_grant_member_idx").on(table.guildId, table.memberId, table.roleId)],
);
