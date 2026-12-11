import { expect, test } from "bun:test";
import { itemProblem, parseEffect, parseShop, parseShopMember, parseShopMembers, parseShopSales, type ItemInput } from "./shop-schema";

const item = (extra: Record<string, unknown> = {}) => ({
  id: "6f1f6f4e-6f1f-4f4e-8f1f-6f1f6f4e6f1f",
  category_id: null,
  name: "Épée",
  description: "",
  icon: null,
  image_url: null,
  kind: "object",
  price: 100,
  effect: { type: "none" },
  stock: null,
  max_per_member: null,
  available_from: null,
  available_until: null,
  required_role_id: null,
  required_days: null,
  required_item_id: null,
  transferable: false,
  sellable: false,
  active: true,
  position: 0,
  units_sold: 0,
  revenue: 0,
  owners: 0,
  ...extra,
});

const shop = (extra: Record<string, unknown> = {}) => ({
  generated_at: "2026-11-05T10:00:00Z",
  currency_name: "pièces",
  settings: { enabled: true, resale_percent: 50, boost_max_percent: 200 },
  categories: [{ id: "c1", name: "Armes", position: 0, items: 1 }],
  items: [item()],
  ...extra,
});

test("parseShop accepte la forme de la fonction SQL", () => {
  const parsed = parseShop(shop());

  expect(parsed?.settings).toEqual({ enabled: true, resalePercent: 50, boostMaxPercent: 200 });
  expect(parsed?.categories).toEqual([{ id: "c1", name: "Armes", position: 0, items: 1 }]);
  expect(parsed?.items[0]).toMatchObject({
    name: "Épée",
    kind: "object",
    price: 100,
    stock: null,
    effect: { type: "none" },
    categoryId: null,
  });
});

test("parseShop refuse ce qui n'a pas la forme attendue", () => {
  expect(parseShop(null)).toBeNull();
  expect(parseShop({})).toBeNull();
  expect(parseShop(shop({ currency_name: " " }))).toBeNull();
  expect(parseShop(shop({ settings: { enabled: "yes", resale_percent: 50, boost_max_percent: 200 } }))).toBeNull();
  expect(parseShop(shop({ settings: { enabled: true, resale_percent: 101, boost_max_percent: 200 } }))).toBeNull();
  expect(parseShop(shop({ settings: { enabled: true, resale_percent: 50, boost_max_percent: 99 } }))).toBeNull();
  expect(parseShop(shop({ items: "x" }))).toBeNull();
  expect(parseShop(shop({ categories: [{ id: 1 }] }))).toBeNull();
  expect(parseShop(shop({ items: [item({ kind: "magic" })] }))).toBeNull();
  expect(parseShop(shop({ items: [item({ price: 1.5 })] }))).toBeNull();
  expect(parseShop(shop({ items: [item({ stock: -1 })] }))).toBeNull();
  expect(parseShop(shop({ items: [item({ stock: "3" })] }))).toBeNull();
  expect(
    parseShop(shop({ items: [item({ effect: { type: "boost", targets: ["fishing"], percent: 150, durationSeconds: 60 } })] })),
  ).toBeNull();
});

test("parseEffect lit chaque effet", () => {
  expect(parseEffect({ type: "role", roleId: "123456789012345678", durationSeconds: null })).toEqual({
    type: "role",
    roleId: "123456789012345678",
    durationSeconds: null,
  });
  expect(parseEffect({ type: "boost", targets: ["work"], percent: 150, durationSeconds: 3600 })).toEqual({
    type: "boost",
    targets: ["work"],
    percent: 150,
    durationSeconds: 3600,
  });
  expect(parseEffect({ type: "money", min: 1, max: 2 })).toEqual({ type: "money", min: 1, max: 2 });
  expect(parseEffect({ type: "tax_shield", durationSeconds: 60 })).toEqual({ type: "tax_shield", durationSeconds: 60 });
  expect(parseEffect({ type: "work_reset" })).toEqual({ type: "work_reset" });
  expect(parseEffect({ type: "role", roleId: "x", durationSeconds: null })).toBeNull();
  expect(parseEffect({ type: "teleport" })).toBeNull();
  expect(parseEffect([])).toBeNull();
});

test("parseShopSales, parseShopMembers et parseShopMember", () => {
  const sales = {
    generated_at: "2026-11-05T10:00:00Z",
    days: 30,
    revenue: 450,
    orders: 2,
    units: 3,
    refunds: 1,
    daily: [{ day: "2026-11-05", revenue: 450, orders: 2 }],
    top: [{ item_id: "i", name: "Épée", units: 3, revenue: 450 }],
    recent: [
      {
        id: "p",
        member_id: "1",
        name: null,
        item_name: "Épée",
        quantity: 1,
        total: 150,
        created_at: "2026-11-05T10:00:00Z",
        refunded: false,
      },
    ],
  };

  expect(parseShopSales(sales)?.recent[0]).toMatchObject({ memberId: "1", name: null, itemName: "Épée", refunded: false });
  expect(parseShopSales({ ...sales, daily: [{ day: 1 }] })).toBeNull();
  expect(parseShopSales({ ...sales, revenue: -1 })).toBeNull();

  expect(parseShopMembers([{ member_id: "1", name: "Aiko", avatar: null, units: 2 }])).toEqual([
    { memberId: "1", name: "Aiko", avatar: null, units: 2 },
  ]);
  expect(parseShopMembers([{ member_id: "1", units: -1 }])).toBeNull();
  expect(parseShopMembers({})).toBeNull();

  const member = {
    member_id: "1",
    name: "Aiko",
    avatar: null,
    stacks: [{ item_id: "i", name: "Épée", icon: null, kind: "object", quantity: 2, archived: false }],
    effects: [{ kind: "boost_work", percent: 150, expires_at: "2026-11-05T11:00:00Z" }],
    role_grants: [{ role_id: "123456789012345678", expires_at: "2026-11-06T11:00:00Z" }],
  };

  expect(parseShopMember(member)).toMatchObject({
    memberId: "1",
    stacks: [{ itemId: "i", quantity: 2 }],
    effects: [{ kind: "boost_work", percent: 150 }],
    roleGrants: [{ roleId: "123456789012345678" }],
  });
  expect(parseShopMember({ ...member, stacks: [{ item_id: "i", quantity: 0.5 }] })).toBeNull();
});

const input = (extra: Partial<ItemInput> = {}): ItemInput => ({
  name: "Épée",
  description: "",
  icon: null,
  imageUrl: null,
  categoryId: null,
  kind: "object",
  price: 100,
  effect: { type: "none" },
  stock: null,
  maxPerMember: null,
  availableFrom: null,
  availableUntil: null,
  requiredRoleId: null,
  requiredDays: null,
  requiredItemId: null,
  transferable: false,
  sellable: false,
  active: true,
  ...extra,
});

test("itemProblem refuse ce que la base refuserait", () => {
  expect(itemProblem(input())).toBeNull();
  expect(itemProblem(input({ name: "  " }))).toContain("Name");
  expect(itemProblem(input({ price: 0 }))).toContain("Price");
  expect(itemProblem(input({ price: Number.NaN }))).toContain("Price");
  expect(itemProblem(input({ stock: -1 }))).toContain("Stock");
  expect(itemProblem(input({ imageUrl: "http://x.test/a.png" }))).toContain("Image");
  expect(itemProblem(input({ availableFrom: "2030-01-02T00:00:00Z", availableUntil: "2030-01-01T00:00:00Z" }))).toContain("end after");
  expect(itemProblem(input({ requiredRoleId: "abc" }))).toContain("role");
  expect(itemProblem(input({ kind: "role", effect: { type: "none" } }))).toContain("effect");
  expect(itemProblem(input({ kind: "object", effect: { type: "work_reset" } }))).toContain("does not fit");
  expect(itemProblem(input({ kind: "role", effect: { type: "role", roleId: "123456789012345678", durationSeconds: 5 } }))).toContain(
    "duration",
  );
  expect(itemProblem(input({ kind: "role", effect: { type: "role", roleId: "123456789012345678", durationSeconds: null } }))).toBeNull();
  expect(itemProblem(input({ kind: "boost", effect: { type: "boost", targets: [], percent: 150, durationSeconds: 3600 } }))).toContain(
    "income",
  );
  expect(
    itemProblem(input({ kind: "boost", effect: { type: "boost", targets: ["work"], percent: 100, durationSeconds: 3600 } })),
  ).toContain("×1.01");
  expect(itemProblem(input({ kind: "consumable", effect: { type: "money", min: 5, max: 1 } }))).toContain("Chest");
  expect(itemProblem(input({ kind: "consumable", effect: { type: "tax_shield", durationSeconds: 86_400 } }))).toBeNull();
});
