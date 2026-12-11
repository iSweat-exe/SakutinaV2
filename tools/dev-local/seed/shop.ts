import type { PGlite } from "@electric-sql/pglite";

import { memberId } from "./shared.ts";

/** Boutique : un petit catalogue, quelques achats récents et l'inventaire de deux membres. */
export async function seedShop(client: PGlite, guildId: string): Promise<void> {
  const now = Date.now();
  const hour = 3_600_000;

  const categories = [
    ["Roles", 0],
    ["Boosts", 1],
    ["Collection", 2],
  ] as const;
  const categoryIds: Record<string, string> = {};
  for (const [name, position] of categories) {
    categoryIds[name] = crypto.randomUUID();
    await client.query("INSERT INTO shop_category (id, guild_id, name, position) VALUES ($1, $2, $3, $4)", [
      categoryIds[name],
      guildId,
      name,
      position,
    ]);
  }
  const items = [
    {
      name: "VIP",
      icon: "⭐",
      category: "Roles",
      kind: "role",
      price: 25000,
      effect: { type: "role", roleId: "1600000000000000001", durationSeconds: 2_592_000 },
      stock: null,
    },
    {
      name: "Work boost",
      icon: "⚡",
      category: "Boosts",
      kind: "boost",
      price: 1500,
      effect: { type: "boost", targets: ["work", "daily"], percent: 150, durationSeconds: 86_400 },
      stock: null,
    },
    {
      name: "Treasure chest",
      icon: "🎁",
      category: "Collection",
      kind: "consumable",
      price: 800,
      effect: { type: "money", min: 400, max: 1600 },
      stock: 40,
      sellable: true,
      transferable: true,
    },
    {
      name: "Tax shield",
      icon: "🛡️",
      category: "Boosts",
      kind: "consumable",
      price: 3000,
      effect: { type: "tax_shield", durationSeconds: 604_800 },
      stock: 10,
    },
    {
      name: "Golden trophy",
      icon: "🏆",
      category: "Collection",
      kind: "object",
      price: 60000,
      effect: { type: "none" },
      stock: 3,
      max: 1,
      transferable: true,
    },
    { name: "Retired badge", icon: null, category: null, kind: "object", price: 500, effect: { type: "none" }, stock: null, active: false },
  ];
  const itemIds: string[] = [];
  for (const [position, item] of items.entries()) {
    const id = crypto.randomUUID();
    itemIds.push(id);
    await client.query(
      `INSERT INTO shop_item (id, guild_id, category_id, name, icon, kind, price, effect, stock, max_per_member, transferable, sellable, active, position)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11, $12, $13, $14)`,
      [
        id,
        guildId,
        item.category ? categoryIds[item.category] : null,
        item.name,
        item.icon,
        item.kind,
        item.price,
        JSON.stringify(item.effect),
        item.stock,
        item.max ?? null,
        item.transferable ?? false,
        item.sellable ?? false,
        item.active ?? true,
        position,
      ],
    );
  }
  for (let n = 0; n < 24; n++) {
    const index = [0, 1, 1, 2, 2, 2, 3][n % 7]!;
    const item = items[index]!;
    const quantity = 1 + (n % 3 === 0 ? 1 : 0);
    await client.query(
      `INSERT INTO shop_purchase (id, guild_id, member_id, item_id, item_name, kind, quantity, unit_price, total, idempotency_key, created_at, refunded_at)
       VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        guildId,
        memberId(n % 20),
        itemIds[index],
        item.name,
        item.kind,
        quantity,
        item.price,
        item.price * quantity,
        `seed-shop-${n}`,
        new Date(now - (n % 14) * 24 * hour - n * 600_000),
        n === 5 ? new Date(now) : null,
      ],
    );
  }
  for (const [member, index, quantity] of [
    [memberId(0), 2, 3],
    [memberId(0), 4, 1],
    [memberId(1), 2, 1],
  ] as const) {
    await client.query("INSERT INTO shop_inventory (guild_id, member_id, item_id, quantity) VALUES ($1, $2, $3, $4)", [
      guildId,
      member,
      itemIds[index],
      quantity,
    ]);
  }
  await client.query("INSERT INTO member_effect (guild_id, member_id, kind, percent, expires_at) VALUES ($1, $2, 'boost_work', 150, $3)", [
    guildId,
    memberId(0),
    new Date(now + 5 * hour),
  ]);
}
