import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { actAs, installFakeSupabaseAuth } from "../../support/fake-supabase.ts";
import { list, num, type Json } from "../../support/json.ts";

// Le refus des non-administrateurs est déjà vérifié pour toute fonction panel_* par panel-functions.test.ts :
// ici, le contenu, la validation en base et l'isolation entre serveurs.
const ADMIN = "11111111-1111-1111-1111-111111111111";
const ROLE = "123456789012345678";
let client: PGlite;
let db: Database;

beforeAll(async () => {
  client = new PGlite();
  db = drizzle(client) as unknown as Database;
  await migrate(db);
  await installFakeSupabaseAuth(client);
  await client.exec(`
    INSERT INTO auth.identities VALUES ('${ADMIN}', 'discord', 'd-admin');
    INSERT INTO panel_admin (guild_id, discord_id, role) VALUES ('g', 'd-admin', 'admin'), ('h', 'd-admin', 'admin');
    INSERT INTO member_profile (guild_id, member_id, display_name, first_seen_at) VALUES ('g', 'aiko', 'Aiko', now()), ('g', 'bao', 'Bao Li', now()), ('h', 'zed', 'Zed', now());
  `);
  await actAs(client, ADMIN);
});

afterAll(async () => {
  await client.close();
});

const call = async (name: string, ...args: unknown[]): Promise<Json> => {
  const marks = args.map((_, index) => `$${index + 1}`).join(", ");

  return (await client.query<{ result: Json }>(`SELECT ${name}(${marks}) AS result`, args)).rows[0]!.result;
};

const refused = async (name: string, ...args: unknown[]): Promise<string> => {
  try {
    await call(name, ...args);
  } catch (error) {
    return (error as Error).message;
  }

  return "";
};

const item = (overrides: Json = {}): Json => ({ name: "Épée", kind: "object", price: 100, ...overrides });
const save = (guild: string, value: Json) => call("panel_set_shop_item", guild, JSON.stringify(value));
const find = (shop: Json, name: string) => (shop.items as Json[]).find((entry) => entry.name === name)!;

test("un serveur sans boutique voit les réglages par défaut et un catalogue vide", async () => {
  const shop = await call("panel_shop", "g");

  expect(shop).toMatchObject({
    currency_name: "pièces",
    settings: { enabled: true, resale_percent: 50, boost_max_percent: 200 },
    categories: [],
    items: [],
  });
});

test("créer un article : champs normalisés, journalisé avec son auteur", async () => {
  const shop = await save(
    "g",
    item({ description: "  Tranchante ", icon: "⚔️", stock: 5, max_per_member: 2, sellable: true, transferable: true }),
  );
  const sword = find(shop, "Épée");

  expect(sword).toMatchObject({
    kind: "object",
    price: 100,
    description: "Tranchante",
    icon: "⚔️",
    stock: 5,
    max_per_member: 2,
    sellable: true,
    transferable: true,
    active: true,
    effect: { type: "none" },
    units_sold: 0,
    revenue: 0,
    owners: 0,
  });

  const audit = (await client.query("SELECT * FROM audit_event WHERE guild_id = 'g' AND action = 'shop.item.created'")).rows as Json[];
  expect(audit).toHaveLength(1);
  expect(audit[0]).toMatchObject({ actor_id: "d-admin", metadata: { item: "Épée", itemId: sword.id, source: "panel" } });
});

test("modifier un article garde son identité ; un autre serveur ne peut ni le voir ni le modifier", async () => {
  const sword = find(await call("panel_shop", "g"), "Épée");
  const updated = await save("g", item({ id: sword.id, price: 150, stock: null }));

  expect(find(updated, "Épée")).toMatchObject({ id: sword.id, price: 150, stock: null });
  expect((updated.items as Json[]).length).toBe(1);
  expect((await call("panel_shop", "h")).items).toEqual([]);
  expect(await refused("panel_set_shop_item", "h", JSON.stringify(item({ id: sword.id })))).toContain("invalid item: unknown item");
});

test("les effets sont validés et cohérents avec le type d'article", async () => {
  const bad = (value: Json) => refused("panel_set_shop_item", "g", JSON.stringify(item(value)));

  expect(await bad({ kind: "role" })).toContain("invalid item: effect");
  expect(await bad({ kind: "role", effect: { type: "role", roleId: "abc" } })).toContain("invalid item: role");
  expect(await bad({ kind: "role", effect: { type: "role", roleId: ROLE, durationSeconds: 5 } })).toContain("invalid item: duration");
  expect(await bad({ kind: "boost", effect: { type: "boost", targets: [], percent: 150, durationSeconds: 3600 } })).toContain(
    "invalid item: targets",
  );
  expect(await bad({ kind: "boost", effect: { type: "boost", targets: ["work"], percent: 100, durationSeconds: 3600 } })).toContain(
    "invalid item: percent",
  );
  expect(await bad({ kind: "boost", effect: { type: "boost", targets: ["work"], percent: 1001, durationSeconds: 3600 } })).toContain(
    "invalid item: percent",
  );
  expect(await bad({ kind: "consumable", effect: { type: "none" } })).toContain("invalid item: effect");
  expect(await bad({ kind: "consumable", effect: { type: "money", min: 50, max: 10 } })).toContain("invalid item: money");
  expect(await bad({ kind: "object", effect: { type: "work_reset" } })).toContain("invalid item: effect");

  const shop = await save(
    "g",
    item({
      name: "Turbo",
      kind: "boost",
      effect: { type: "boost", targets: ["interest", "work", "work"], percent: 150, durationSeconds: 3600, extra: 1 },
    }),
  );
  expect(find(shop, "Turbo").effect).toEqual({ type: "boost", targets: ["work", "interest"], percent: 150, durationSeconds: 3600 });

  const role = await save(
    "g",
    item({ name: "VIP", kind: "role", sellable: true, transferable: true, effect: { type: "role", roleId: ROLE, durationSeconds: null } }),
  );
  // Un rôle s'applique à l'achat : ni revendable ni transférable.
  expect(find(role, "VIP")).toMatchObject({
    sellable: false,
    transferable: false,
    effect: { type: "role", roleId: ROLE, durationSeconds: null },
  });

  const chest = await save("g", item({ name: "Coffre", kind: "consumable", effect: { type: "money", min: 10, max: 20 } }));
  expect(find(chest, "Coffre").effect).toEqual({ type: "money", min: 10, max: 20 });
});

test("les autres champs sont bornés comme dans le bot", async () => {
  const bad = (value: Json) => refused("panel_set_shop_item", "g", JSON.stringify(item(value)));

  expect(await bad({ name: "  " })).toContain("invalid item: name");
  expect(await bad({ name: "x".repeat(61) })).toContain("invalid item: name");
  expect(await bad({ price: 0 })).toContain("invalid item: price");
  expect(await bad({ price: 1_000_000_001 })).toContain("invalid item: price");
  expect(await bad({ price: 1.5 })).toContain("invalid item: price");
  expect(await bad({ price: "100" })).toContain("invalid item: price");
  expect(await bad({ kind: "magic" })).toContain("invalid item: kind");
  expect(await bad({ stock: -1 })).toContain("invalid item: stock");
  expect(await bad({ max_per_member: 0 })).toContain("invalid item: max_per_member");
  expect(await bad({ required_days: 4000 })).toContain("invalid item: required_days");
  expect(await bad({ required_role_id: "x" })).toContain("invalid item: required_role");
  expect(await bad({ image_url: "http://exemple.test/a.png" })).toContain("invalid item: image");
  expect(await bad({ description: "x".repeat(301) })).toContain("invalid item: description");
  expect(await bad({ available_from: "2030-01-02T00:00:00Z", available_until: "2030-01-01T00:00:00Z" })).toContain("invalid item: window");
  expect(await bad({ available_from: "pas une date" })).toContain("invalid item: window");
  expect(await bad({ category_id: crypto.randomUUID() })).toContain("invalid item: category");
  expect(await bad({ required_item_id: crypto.randomUUID() })).toContain("invalid item: required_item");
  expect(await refused("panel_set_shop_item", "g", "[]")).toContain("invalid item");
});

test("catégories : créer, renommer sans doublon, supprimer sans supprimer les articles", async () => {
  let shop = await call("panel_set_shop_category", "g", null, "Armes", false);
  const category = (shop.categories as Json[])[0]!;
  expect(category).toMatchObject({ name: "Armes", items: 0 });

  expect(await refused("panel_set_shop_category", "g", null, " armes ", false)).toContain("already exists");
  expect(await refused("panel_set_shop_category", "g", null, "", false)).toContain("invalid category name");
  expect(await refused("panel_set_shop_category", "h", category.id, "Piraté", false)).toContain("invalid category");

  shop = await call("panel_set_shop_category", "g", category.id, "Lames", false);
  expect((shop.categories as Json[])[0]!.name).toBe("Lames");

  const sword = find(shop, "Épée");
  shop = await save("g", item({ id: sword.id, price: 150, category_id: category.id }));
  expect(find(shop, "Épée").category_id).toBe(category.id);
  // Une catégorie d'un autre serveur est refusée.
  expect(await refused("panel_set_shop_item", "h", JSON.stringify(item({ category_id: category.id })))).toContain("invalid item: category");

  shop = await call("panel_set_shop_category", "g", category.id, null, true);
  expect(shop.categories).toEqual([]);
  expect(find(shop, "Épée").category_id).toBeNull();
});

test("masquer, remettre en vente, archiver : l'article archivé quitte le catalogue mais reste dans les inventaires", async () => {
  const sword = find(await call("panel_shop", "g"), "Épée");

  let shop = await call("panel_set_shop_item_state", "g", sword.id, false, false);
  expect(find(shop, "Épée").active).toBe(false);
  shop = await call("panel_set_shop_item_state", "g", sword.id, true, false);
  expect(find(shop, "Épée").active).toBe(true);

  const medal = find(await save("g", item({ name: "Médaille" })), "Médaille");
  await call("panel_set_shop_inventory", "g", "aiko", medal.id, 2);
  shop = await call("panel_set_shop_item_state", "g", medal.id, null, true);
  expect((shop.items as Json[]).map((entry) => entry.name)).not.toContain("Médaille");

  const member = await call("panel_shop_member", "g", "aiko");
  expect(member.stacks).toEqual([expect.objectContaining({ name: "Médaille", quantity: 2, archived: true })]);

  expect(await refused("panel_set_shop_item_state", "g", medal.id, true, false)).toContain("unknown item");
  expect(await refused("panel_set_shop_item_state", "g", sword.id, null, false)).toContain("invalid item");
  expect(await refused("panel_set_shop_item", "g", JSON.stringify(item({ id: medal.id })))).toContain("unknown item");
  expect((await client.query("SELECT 1 FROM audit_event WHERE action = 'shop.item.archived' AND guild_id = 'g'")).rows).toHaveLength(1);
});

test("donner et retirer : quantités, verrous, journal, sans toucher au solde", async () => {
  const sword = find(await call("panel_shop", "g"), "Épée");

  let member = await call("panel_set_shop_inventory", "g", "bao", sword.id, 3);
  expect(member).toMatchObject({ member_id: "bao", name: "Bao Li", stacks: [expect.objectContaining({ item_id: sword.id, quantity: 3 })] });
  member = await call("panel_set_shop_inventory", "g", "bao", sword.id, -1);
  expect(list(member.stacks)[0]!.quantity).toBe(2);

  expect(await refused("panel_set_shop_inventory", "g", "bao", sword.id, -5)).toContain("not owned");
  expect(await refused("panel_set_shop_inventory", "g", "bao", sword.id, 0)).toContain("invalid quantity");
  expect(await refused("panel_set_shop_inventory", "g", "bao", sword.id, 1001)).toContain("invalid quantity");
  expect(await refused("panel_set_shop_inventory", "g", "inconnu", sword.id, 1)).toContain("unknown member");
  // Le membre d'un autre serveur n'est pas connu ici, l'article d'un autre serveur non plus.
  expect(await refused("panel_set_shop_inventory", "g", "zed", sword.id, 1)).toContain("unknown member");
  expect(await refused("panel_set_shop_inventory", "h", "zed", sword.id, 1)).toContain("invalid item");

  const turbo = find(await call("panel_shop", "g"), "Turbo");
  expect(await refused("panel_set_shop_inventory", "g", "bao", turbo.id, 1)).toContain("invalid item");

  member = await call("panel_set_shop_inventory", "g", "bao", sword.id, -2);
  expect(member.stacks).toEqual([]);

  const actions = (
    await client.query(
      "SELECT action, target_id, actor_id FROM audit_event WHERE action IN ('shop.give','shop.take') AND target_id = 'bao' ORDER BY occurred_at, action",
    )
  ).rows as Json[];
  expect(actions.map((row: Json) => row.action).sort()).toEqual(["shop.give", "shop.take", "shop.take"]);
  expect(actions.every((row: Json) => row.actor_id === "d-admin")).toBe(true);
});

test("l'inventaire d'un membre montre ses boosts actifs (pas les expirés) et ses rôles temporaires", async () => {
  await client.exec(`
    INSERT INTO member_effect (guild_id, member_id, kind, percent, expires_at) VALUES
      ('g', 'aiko', 'boost_work', 150, now() + interval '1 hour'),
      ('g', 'aiko', 'boost_daily', 150, now() - interval '1 hour');
    INSERT INTO role_grant (guild_id, member_id, role_id, source, expires_at, next_attempt_at) VALUES ('g', 'aiko', '${ROLE}', 'shop', now() + interval '1 day', now() + interval '1 day');
  `);

  const member = await call("panel_shop_member", "g", "aiko");
  expect(member.effects).toEqual([expect.objectContaining({ kind: "boost_work", percent: 150 })]);
  expect(member.role_grants).toEqual([expect.objectContaining({ role_id: ROLE })]);
  expect(await refused("panel_shop_member", "g", "pas valide!")).toContain("invalid member");
});

test("recherche de membres : par nom ou identifiant, sans caractères joker, propres au serveur", async () => {
  const names = async (query: string) => ((await call("panel_shop_members", "g", query)) as unknown as Json[]).map((row) => row.member_id);

  expect(await names("bao")).toEqual(["bao"]);
  expect(await names("LI")).toEqual(["bao"]);
  expect(await names("%")).toEqual([]);
  expect(await names("zed")).toEqual([]);
  expect(await names("")).toEqual(["aiko"]);
  expect(await refused("panel_shop_members", "g", "x".repeat(65))).toContain("invalid query");
});

test("ventes : recettes sans les remboursements, jours, meilleurs articles, derniers achats, propres au serveur", async () => {
  const sword = find(await call("panel_shop", "g"), "Épée");
  await client.exec(`
    INSERT INTO shop_purchase (id, guild_id, member_id, item_id, item_name, kind, quantity, unit_price, total, idempotency_key, created_at, refunded_at) VALUES
      (gen_random_uuid(), 'g', 'aiko', '${sword.id}', 'Épée', 'object', 2, 150, 300, 'k1', now(), NULL),
      (gen_random_uuid(), 'g', 'bao', '${sword.id}', 'Épée', 'object', 1, 150, 150, 'k2', now() - interval '2 days', NULL),
      (gen_random_uuid(), 'g', 'bao', '${sword.id}', 'Épée', 'object', 1, 150, 150, 'k3', now(), now()),
      (gen_random_uuid(), 'g', 'aiko', '${sword.id}', 'Épée', 'object', 1, 150, 150, 'k4', now() - interval '40 days', NULL);
  `);

  const sales = await call("panel_shop_sales", "g", 30);

  expect(sales).toMatchObject({ days: 30, revenue: 450, orders: 2, units: 3, refunds: 1 });
  expect(sales.daily).toHaveLength(30);
  expect((sales.daily as Json[]).reduce((sum, day) => sum + num(day.revenue), 0)).toBe(450);
  expect(sales.top).toEqual([{ item_id: sword.id, name: "Épée", units: 3, revenue: 450 }]);
  expect((sales.recent as Json[]).map((row) => row.member_id)).toContain("aiko");
  expect(list(sales.recent)[0]).toHaveProperty("name");
  expect((await call("panel_shop_sales", "g", 90)).revenue).toBe(600);
  expect((await call("panel_shop_sales", "h", 30)).revenue).toBe(0);
  expect(await refused("panel_shop_sales", "g", 0)).toContain("invalid days");
  expect(await refused("panel_shop_sales", "g", 91)).toContain("invalid days");

  const shop = await call("panel_shop", "g");
  expect(find(shop, "Épée")).toMatchObject({ units_sold: 4, revenue: 600 });
});

test("réglages : valeurs bornées, omises = inchangées, journalisés", async () => {
  let shop = await call("panel_set_shop_settings", "g", false, 30, 300);
  expect(shop.settings).toEqual({ enabled: false, resale_percent: 30, boost_max_percent: 300 });

  shop = await call("panel_set_shop_settings", "g", true, null, null);
  expect(shop.settings).toEqual({ enabled: true, resale_percent: 30, boost_max_percent: 300 });

  expect(await refused("panel_set_shop_settings", "g", null, 101, null)).toContain("invalid resale percent");
  expect(await refused("panel_set_shop_settings", "g", null, null, 99)).toContain("invalid boost maximum");
  expect(await refused("panel_set_shop_settings", "g", null, null, 1001)).toContain("invalid boost maximum");
  expect((await call("panel_shop", "h")).settings).toEqual({ enabled: true, resale_percent: 50, boost_max_percent: 200 });
  expect((await client.query("SELECT 1 FROM audit_event WHERE action = 'settings.shop' AND guild_id = 'g'")).rows).toHaveLength(2);
});
