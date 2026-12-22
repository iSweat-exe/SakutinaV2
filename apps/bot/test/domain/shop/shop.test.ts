import { PGlite } from "@electric-sql/pglite";
import { afterAll, describe, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { PostgresEconomyStore } from "@/database/postgres/repositories/postgres-economy-store.ts";
import { PostgresShopStore } from "@/database/postgres/repositories/postgres-shop-store.ts";
import { MemoryEconomyStore } from "@/database/in-memory/memory-economy-store.ts";
import { MemoryShopStore } from "@/database/in-memory/memory-shop-store.ts";
import { EconomyError } from "@/domain/economy/economy-error.ts";
import { EconomyService } from "@/domain/economy/economy-service.ts";
import type { EconomyStore } from "@/domain/economy/economy-store.ts";
import { ShopError } from "@/domain/shop/shop-error.ts";
import { ShopService } from "@/domain/shop/shop-service.ts";
import { createShopRoles } from "@/domain/shop/shop-roles.ts";
import { RoleGrantService } from "@/domain/roles/role-grant-service.ts";
import { MemoryRoleGrantStore } from "@/database/in-memory/memory-role-store.ts";
import type { MemberRolePort, RoleChange } from "@/domain/roles/role-types.ts";
import type { ShopStore } from "@/domain/shop/shop-store.ts";
import type { ItemDraft } from "@/domain/shop/shop-catalog.ts";
import type { MemberContext } from "@/domain/shop/shop-types.ts";

const pglite = new PGlite();
const database = drizzle(pglite) as unknown as Database;
await migrate(database);
afterAll(async () => {
  await pglite.close();
});

const DAY = 86_400_000;
// Un mercredi : le passage hebdomadaire de l'économie n'a lieu que le dimanche.
let now = new Date("2026-11-04T12:00:00.000Z");
const clock = () => now;
const advance = (ms: number) => {
  now = new Date(now.getTime() + ms);
};

const ROLE = "123456789012345678";
const OUTSIDER: MemberContext = { roleIds: [], joinedAt: new Date("2026-01-01T00:00:00.000Z") };

type Harness = Readonly<{
  economy: EconomyService;
  shop: ShopService;
  store: ShopStore;
  economyStore: EconomyStore;
  gateway: FakeRoles;
  grants: RoleGrantService;
  guild: string;
}>;

class FakeRoles implements MemberRolePort {
  /** Ce que `check` répond. */
  state: "ok" | "missing" | "too_high" = "ok";
  addWorks = true;
  removal: RoleChange = "ok";
  readonly added: string[] = [];
  readonly removed: string[] = [];
  readonly held = new Set<string>();

  async check(): Promise<"ok" | "missing" | "too_high"> {
    return this.state;
  }

  async holds(_guild: string, member: string, role: string): Promise<boolean> {
    return this.held.has(`${member}:${role}`);
  }

  async add(_guild: string, member: string, role: string): Promise<RoleChange> {
    if (!this.addWorks) return "failed";

    this.added.push(`${member}:${role}`);
    this.held.add(`${member}:${role}`);

    return "ok";
  }

  async remove(_guild: string, member: string, role: string): Promise<RoleChange> {
    if (this.removal !== "failed") {
      this.removed.push(`${member}:${role}`);
      this.held.delete(`${member}:${role}`);
    }

    return this.removal;
  }
}

const variants: [string, () => { economyStore: EconomyStore; store: ShopStore }][] = [
  [
    "mémoire",
    () => {
      const economyStore = new MemoryEconomyStore();

      return { economyStore, store: new MemoryShopStore(economyStore) };
    },
  ],
  ["PostgreSQL (PGlite)", () => ({ economyStore: new PostgresEconomyStore(database), store: new PostgresShopStore(database) })],
];

let counter = 0;

function harness(make: () => { economyStore: EconomyStore; store: ShopStore }): Harness {
  const { economyStore, store } = make();
  const gateway = new FakeRoles();
  // Grants are keyed by guild, and each test has its own: one memory store per harness is enough.
  const grants = new RoleGrantService(new MemoryRoleGrantStore(), gateway, clock);
  const shop = new ShopService(
    store,
    createShopRoles(() => gateway.check(), grants),
    clock,
    () => 0,
  );
  const economy = new EconomyService(economyStore, clock, () => 0.5, shop);
  counter += 1;

  return { economy, shop, store, economyStore, gateway, grants, guild: `guild-${counter}-${crypto.randomUUID().slice(0, 8)}` };
}

const object = (patch: Partial<ItemDraft> = {}): ItemDraft => ({ name: "Épée", kind: "object", price: 100, ...patch });

async function rejection<T extends Error>(promise: Promise<unknown>, type: new (...args: never[]) => T): Promise<T> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(type);

    return error as T;
  }

  throw new Error("expected the operation to be refused");
}

/** Solde du portefeuille d'un membre qui vient de recevoir `amount` de la réserve. */
async function fund(h: Harness, member: string, amount: number): Promise<void> {
  await h.economy.grantStartingBalance(h.guild, member, amount);
}

let key = 0;
const nextKey = (): string => `k-${(key += 1)}`;

for (const [label, make] of variants) {
  describe(`boutique — ${label}`, () => {
    test("un achat débite le membre, crédite la réserve, retire le stock et remplit l'inventaire", async () => {
      const h = harness(make);
      const item = await h.shop.saveItem(h.guild, object({ price: 250, stock: 5 }));
      await fund(h, "aiko", 1000);
      const before = await h.economy.pools(h.guild);

      const result = await h.shop.buy(h.guild, "aiko", item.id, 2, OUTSIDER, nextKey());

      expect(result.replayed).toBe(false);
      expect((await h.economy.getAccount(h.guild, "aiko")).wallet).toBe(500);
      expect((await h.economy.pools(h.guild)).reserve).toBe(before.reserve + 500);
      expect((await h.shop.item(h.guild, item.id))?.stock).toBe(3);
      expect((await h.shop.inventory(h.guild, "aiko")).stacks.map((stack) => [stack.item.name, stack.quantity])).toEqual([["Épée", 2]]);
    });

    test("la même clé rejoue l'achat sans rien réécrire", async () => {
      const h = harness(make);
      const item = await h.shop.saveItem(h.guild, object({ stock: 3 }));
      await fund(h, "aiko", 1000);
      const same = nextKey();

      await h.shop.buy(h.guild, "aiko", item.id, 1, OUTSIDER, same);
      const again = await h.shop.buy(h.guild, "aiko", item.id, 1, OUTSIDER, same);

      expect(again.replayed).toBe(true);
      expect((await h.economy.getAccount(h.guild, "aiko")).wallet).toBe(900);
      expect((await h.shop.item(h.guild, item.id))?.stock).toBe(2);
    });

    test("refus : fonds insuffisants, stock, limite par membre, boutique fermée, hors période — rien n'est écrit", async () => {
      const h = harness(make);
      const item = await h.shop.saveItem(h.guild, object({ price: 400, stock: 1, maxPerMember: 1 }));
      await fund(h, "aiko", 500);

      expect((await rejection(h.shop.buy(h.guild, "aiko", item.id, 2, OUTSIDER, nextKey()), ShopError)).code).toBe("sold_out");
      await h.shop.buy(h.guild, "aiko", item.id, 1, OUTSIDER, nextKey());
      expect((await rejection(h.shop.buy(h.guild, "aiko", item.id, 1, OUTSIDER, nextKey()), ShopError)).code).toBe("sold_out");

      const limited = await h.shop.saveItem(h.guild, object({ name: "Rare", price: 10, maxPerMember: 1 }));
      await h.shop.buy(h.guild, "aiko", limited.id, 1, OUTSIDER, nextKey());
      expect((await rejection(h.shop.buy(h.guild, "aiko", limited.id, 1, OUTSIDER, nextKey()), ShopError)).code).toBe("limit_reached");

      const dear = await h.shop.saveItem(h.guild, object({ name: "Cher", price: 1_000 }));
      expect((await rejection(h.shop.buy(h.guild, "aiko", dear.id, 1, OUTSIDER, nextKey()), EconomyError)).code).toBe("insufficient_funds");

      const later = await h.shop.saveItem(h.guild, object({ name: "Bientôt", price: 1, availableFrom: new Date(now.getTime() + DAY) }));
      expect((await rejection(h.shop.buy(h.guild, "aiko", later.id, 1, OUTSIDER, nextKey()), ShopError)).code).toBe("item_unavailable");

      await h.store.saveSettings(h.guild, { enabled: false, resalePercent: 50, boostMaxPercent: 200 });
      expect((await rejection(h.shop.buy(h.guild, "aiko", limited.id, 1, OUTSIDER, nextKey()), ShopError)).code).toBe("shop_closed");
      expect((await h.economy.getAccount(h.guild, "aiko")).wallet).toBe(500 - 400 - 10);
    });

    test("prérequis : rôle, ancienneté et objet possédé", async () => {
      const h = harness(make);
      const key_ = await h.shop.saveItem(h.guild, object({ name: "Clé", price: 1 }));
      const vip = await h.shop.saveItem(
        h.guild,
        object({ name: "VIP", price: 10, requiredRoleId: ROLE, requiredDays: 30, requiredItemId: key_.id }),
      );
      await fund(h, "aiko", 1000);
      const young: MemberContext = { roleIds: [ROLE], joinedAt: new Date(now.getTime() - 2 * DAY) };
      const veteran: MemberContext = { roleIds: [ROLE], joinedAt: new Date(now.getTime() - 60 * DAY) };

      expect((await rejection(h.shop.buy(h.guild, "aiko", vip.id, 1, OUTSIDER, nextKey()), ShopError)).details.requirement).toBe("role");
      expect((await rejection(h.shop.buy(h.guild, "aiko", vip.id, 1, young, nextKey()), ShopError)).details.requirement).toBe("days");
      expect((await rejection(h.shop.buy(h.guild, "aiko", vip.id, 1, veteran, nextKey()), ShopError)).details.requirement).toBe("item");

      await h.shop.buy(h.guild, "aiko", key_.id, 1, OUTSIDER, nextKey());
      expect((await h.shop.buy(h.guild, "aiko", vip.id, 1, veteran, nextKey())).replayed).toBe(false);
    });

    test("un boost s'applique à l'achat, sa durée s'additionne et son multiplicateur est plafonné", async () => {
      const h = harness(make);
      const boost = await h.shop.saveItem(h.guild, {
        name: "Turbo",
        kind: "boost",
        price: 50,
        effect: { type: "boost", targets: ["work", "daily"], percent: 500, durationSeconds: 3600 },
      });
      await fund(h, "aiko", 1000);

      await h.shop.buy(h.guild, "aiko", boost.id, 1, OUTSIDER, nextKey());
      await h.shop.buy(h.guild, "aiko", boost.id, 1, OUTSIDER, nextKey());

      expect(await h.shop.boostPercent(h.guild, "aiko", "work", now)).toBe(200);
      expect(await h.shop.boostPercent(h.guild, "aiko", "interest", now)).toBe(100);
      const { effects } = await h.shop.inventory(h.guild, "aiko");
      expect(effects.map((effect) => effect.kind).sort()).toEqual(["boost_daily", "boost_work"]);
      expect(effects[0]!.expiresAt.getTime()).toBe(now.getTime() + 2 * 3600 * 1000);

      advance(3 * 3600 * 1000);
      expect(await h.shop.boostPercent(h.guild, "aiko", "work", now)).toBe(100);
    });

    test("/economy work avec un boost : le bonus vient de la réserve, hors du budget des salaires", async () => {
      const boosted = harness(make);

      const boost = await boosted.shop.saveItem(boosted.guild, {
        name: "Turbo",
        kind: "boost",
        price: 10,
        effect: { type: "boost", targets: ["work"], percent: 200, durationSeconds: 3600 },
      });
      await fund(boosted, "aiko", 100);
      await boosted.shop.buy(boosted.guild, "aiko", boost.id, 1, OUTSIDER, nextKey());
      const walletBefore = (await boosted.economy.getAccount(boosted.guild, "aiko")).wallet;
      const poolsBefore = await boosted.economy.pools(boosted.guild);

      await boosted.economy.work(boosted.guild, "aiko", "w2", 10);

      const gained = (await boosted.economy.getAccount(boosted.guild, "aiko")).wallet - walletBefore;
      const poolsAfter = await boosted.economy.pools(boosted.guild);

      const base = poolsAfter.salary.paid;

      expect(base).toBeGreaterThan(0);
      // Le budget du jour n'a été entamé que de la part de base ; la réserve a payé base × 2 au total.
      expect(gained).toBe(base * 2);
      expect(poolsBefore.reserve - poolsAfter.reserve).toBe(base * 2);
    });

    test("revente : une part du prix rendue par la réserve, jamais au-delà de son solde", async () => {
      const h = harness(make);
      const item = await h.shop.saveItem(h.guild, object({ price: 200, sellable: true }));
      const fixed = await h.shop.saveItem(h.guild, object({ name: "Fixe", price: 200 }));
      await fund(h, "aiko", 1000);
      await h.shop.buy(h.guild, "aiko", item.id, 2, OUTSIDER, nextKey());
      await h.shop.buy(h.guild, "aiko", fixed.id, 1, OUTSIDER, nextKey());
      const reserve = (await h.economy.pools(h.guild)).reserve;

      const sold = await h.shop.sell(h.guild, "aiko", item.id, 1, nextKey());

      expect(sold.replayed).toBe(false);
      expect((await h.economy.getAccount(h.guild, "aiko")).wallet).toBe(1000 - 600 + 100);
      expect((await h.economy.pools(h.guild)).reserve).toBe(reserve - 100);
      expect((await rejection(h.shop.sell(h.guild, "aiko", fixed.id, 1, nextKey()), ShopError)).code).toBe("not_sellable");
      expect((await rejection(h.shop.sell(h.guild, "aiko", item.id, 5, nextKey()), ShopError)).code).toBe("not_owned");
    });

    test("coffre, remise à zéro de /work et bouclier d'impôt", async () => {
      const h = harness(make);
      const chest = await h.shop.saveItem(h.guild, {
        name: "Coffre",
        kind: "consumable",
        price: 10,
        effect: { type: "money", min: 300, max: 300 },
      });
      const reset = await h.shop.saveItem(h.guild, { name: "Réveil", kind: "consumable", price: 10, effect: { type: "work_reset" } });
      const shield = await h.shop.saveItem(h.guild, {
        name: "Bouclier",
        kind: "consumable",
        price: 10,
        effect: { type: "tax_shield", durationSeconds: 7 * 24 * 3600 },
      });
      await fund(h, "aiko", 1000);
      for (const item of [chest, reset, shield]) {
        await h.shop.buy(h.guild, "aiko", item.id, 1, OUTSIDER, nextKey());
      }

      const wallet = (await h.economy.getAccount(h.guild, "aiko")).wallet;
      const reserve = (await h.economy.pools(h.guild)).reserve;
      await h.shop.use(h.guild, "aiko", chest.id, nextKey());
      expect((await h.economy.getAccount(h.guild, "aiko")).wallet).toBe(wallet + 300);
      expect((await h.economy.pools(h.guild)).reserve).toBe(reserve - 300);

      expect((await rejection(h.shop.use(h.guild, "aiko", reset.id, nextKey()), ShopError)).code).toBe("nothing_to_reset");
      expect((await h.shop.inventory(h.guild, "aiko")).stacks.some((stack) => stack.item.id === reset.id)).toBe(true);
      await h.economy.work(h.guild, "aiko", "w", 10);
      expect((await h.economy.getAccount(h.guild, "aiko")).lastWorkAt).not.toBeNull();
      await h.shop.use(h.guild, "aiko", reset.id, nextKey());
      expect((await h.economy.getAccount(h.guild, "aiko")).lastWorkAt).toBeNull();

      await h.shop.use(h.guild, "aiko", shield.id, nextKey());
      expect((await h.shop.shielded(h.guild, now)).has("aiko")).toBe(true);
      expect((await h.shop.shielded(h.guild, new Date(now.getTime() + 8 * DAY))).has("aiko")).toBe(false);
      expect((await rejection(h.shop.use(h.guild, "aiko", shield.id, nextKey()), ShopError)).code).toBe("not_owned");
    });

    test("l'impôt du dimanche épargne les membres protégés", async () => {
      const h = harness(make);
      const shield = await h.shop.saveItem(h.guild, {
        name: "Bouclier",
        kind: "consumable",
        price: 10,
        effect: { type: "tax_shield", durationSeconds: 7 * 24 * 3600 },
      });
      const rich = 5_000_000;

      await h.economyStore.mintArrival(h.guild, "riche", rich, now);
      await h.economyStore.mintArrival(h.guild, "protege", rich, now);
      await h.economy.grantStartingBalance(h.guild, "riche", 400_000);
      await h.economy.grantStartingBalance(h.guild, "protege", 400_000);
      for (const poor of ["p1", "p2", "p3", "p4", "p5"]) {
        await h.economy.grantStartingBalance(h.guild, poor, 1000);
      }
      await h.shop.adjustInventory(h.guild, "protege", shield.id, 1);
      await h.shop.use(h.guild, "protege", shield.id, nextKey());

      now = new Date("2026-11-08T12:00:00.000Z");
      const plan = await h.economy.weekly(h.guild, 50, 100);

      expect(plan).not.toBeNull();
      expect(plan!.taxes.map((tax) => tax.memberId)).toEqual(["riche"]);
      now = new Date("2026-11-04T12:00:00.000Z");
    });

    test("un rôle : Discord est vérifié avant de payer, rendu en cas d'échec, enregistré s'il est temporaire", async () => {
      const h = harness(make);
      const role = await h.shop.saveItem(h.guild, {
        name: "Couleur",
        kind: "role",
        price: 100,
        stock: 2,
        effect: { type: "role", roleId: ROLE, durationSeconds: 7 * 24 * 3600 },
      });
      await fund(h, "aiko", 500);

      h.gateway.state = "too_high";
      expect((await rejection(h.shop.buy(h.guild, "aiko", role.id, 1, OUTSIDER, nextKey()), ShopError)).code).toBe("role_unavailable");
      expect((await h.economy.getAccount(h.guild, "aiko")).wallet).toBe(500);

      h.gateway.state = "ok";
      h.gateway.addWorks = false;
      const reserve = (await h.economy.pools(h.guild)).reserve;
      expect((await rejection(h.shop.buy(h.guild, "aiko", role.id, 1, OUTSIDER, nextKey()), ShopError)).code).toBe("role_failed");
      expect((await h.economy.getAccount(h.guild, "aiko")).wallet).toBe(500);
      expect((await h.economy.pools(h.guild)).reserve).toBe(reserve);
      expect((await h.shop.item(h.guild, role.id))?.stock).toBe(2);

      h.gateway.addWorks = true;
      const bought = await h.shop.buy(h.guild, "aiko", role.id, 1, OUTSIDER, nextKey());
      expect(bought.replayed).toBe(false);
      expect(h.gateway.added).toEqual([`aiko:${ROLE}`]);
      expect((await h.shop.inventory(h.guild, "aiko")).roleGrants.map((grant) => grant.roleId)).toEqual([ROLE]);

      expect(await h.grants.expire()).toBe(0);
      advance(8 * DAY);
      expect(await h.grants.expire()).toBe(1);
      expect(h.gateway.removed).toEqual([`aiko:${ROLE}`]);
      expect((await h.shop.inventory(h.guild, "aiko")).roleGrants).toEqual([]);
    });

    test("un rôle que Discord n'a pas pu retirer est réessayé", async () => {
      const h = harness(make);
      const role = await h.shop.saveItem(h.guild, {
        name: "Court",
        kind: "role",
        price: 10,
        effect: { type: "role", roleId: ROLE, durationSeconds: 3600 },
      });
      await fund(h, "aiko", 100);
      await h.shop.buy(h.guild, "aiko", role.id, 1, OUTSIDER, nextKey());
      advance(2 * 3600 * 1000);

      h.gateway.removal = "failed";
      expect(await h.grants.expire()).toBe(0);
      h.gateway.removal = "gone";
      // Not before the backoff has passed.
      expect(await h.grants.expire()).toBe(0);
      advance(2 * 60 * 1000);
      expect(await h.grants.expire()).toBe(1);
    });

    test("un consommable qui donne un rôle : l'exemplaire est rendu si Discord échoue", async () => {
      const h = harness(make);
      const potion = await h.shop.saveItem(h.guild, {
        name: "Potion",
        kind: "consumable",
        price: 10,
        effect: { type: "role", roleId: ROLE, durationSeconds: null },
      });
      await fund(h, "aiko", 100);
      await h.shop.buy(h.guild, "aiko", potion.id, 1, OUTSIDER, nextKey());

      h.gateway.addWorks = false;
      expect((await rejection(h.shop.use(h.guild, "aiko", potion.id, nextKey()), ShopError)).code).toBe("role_failed");
      expect((await h.shop.inventory(h.guild, "aiko")).stacks[0]?.quantity).toBe(1);

      h.gateway.addWorks = true;
      await h.shop.use(h.guild, "aiko", potion.id, nextKey());
      expect((await h.shop.inventory(h.guild, "aiko")).stacks).toEqual([]);
    });

    test("don : seulement les objets transférables, jamais à soi-même, jamais plus que ce qu'on a", async () => {
      const h = harness(make);
      const gift = await h.shop.saveItem(h.guild, object({ name: "Cadeau", price: 5, transferable: true }));
      const own = await h.shop.saveItem(h.guild, object({ name: "Perso", price: 5 }));
      await fund(h, "aiko", 100);
      await h.shop.buy(h.guild, "aiko", gift.id, 2, OUTSIDER, nextKey());
      await h.shop.buy(h.guild, "aiko", own.id, 1, OUTSIDER, nextKey());

      await h.shop.gift(h.guild, "aiko", "bao", gift.id, 1);
      expect((await h.shop.inventory(h.guild, "bao")).stacks.map((stack) => stack.quantity)).toEqual([1]);
      expect((await rejection(h.shop.gift(h.guild, "aiko", "bao", own.id, 1), ShopError)).code).toBe("not_transferable");
      expect((await rejection(h.shop.gift(h.guild, "aiko", "aiko", gift.id, 1), ShopError)).code).toBe("self_gift");
      expect((await rejection(h.shop.gift(h.guild, "aiko", "bao", gift.id, 5), ShopError)).code).toBe("not_owned");
    });

    test("un article archivé quitte la vente mais reste dans les inventaires", async () => {
      const h = harness(make);
      const item = await h.shop.saveItem(h.guild, object({ price: 5 }));
      await fund(h, "aiko", 100);
      await h.shop.buy(h.guild, "aiko", item.id, 1, OUTSIDER, nextKey());

      await h.shop.archiveItem(h.guild, item.id);

      expect((await h.shop.catalog(h.guild)).items).toEqual([]);
      expect((await rejection(h.shop.buy(h.guild, "aiko", item.id, 1, OUTSIDER, nextKey()), ShopError)).code).toBe("item_unavailable");
      expect((await h.shop.inventory(h.guild, "aiko")).stacks).toHaveLength(1);
    });

    test("les articles d'un autre serveur sont introuvables", async () => {
      const h = harness(make);
      const other = harness(make);
      const item = await other.shop.saveItem(other.guild, object());
      await fund(h, "aiko", 100);

      expect((await rejection(h.shop.buy(h.guild, "aiko", item.id, 1, OUTSIDER, nextKey()), ShopError)).code).toBe("item_not_found");
      expect((await rejection(h.shop.saveItem(h.guild, object(), item.id), ShopError)).code).toBe("item_not_found");
    });

    test("/me forget efface inventaire, achats, boosts et rôles temporaires", async () => {
      const h = harness(make);
      const item = await h.shop.saveItem(h.guild, object({ price: 5 }));
      const boost = await h.shop.saveItem(h.guild, {
        name: "Turbo",
        kind: "boost",
        price: 5,
        effect: { type: "boost", targets: ["work"], percent: 150, durationSeconds: 3600 },
      });
      const role = await h.shop.saveItem(h.guild, {
        name: "Court",
        kind: "role",
        price: 5,
        effect: { type: "role", roleId: ROLE, durationSeconds: 3600 },
      });
      await fund(h, "aiko", 100);
      for (const bought of [item, boost, role]) {
        await h.shop.buy(h.guild, "aiko", bought.id, 1, OUTSIDER, nextKey());
      }

      await h.grants.forget(h.guild, "aiko");
      await h.shop.forget(h.guild, "aiko");

      const inventory = await h.shop.inventory(h.guild, "aiko");
      expect(inventory.stacks).toEqual([]);
      expect(inventory.effects).toEqual([]);
      expect(inventory.roleGrants).toEqual([]);
      expect(h.gateway.removed).toEqual([`aiko:${ROLE}`]);
      expect((await h.store.sales(h.guild, new Date(0))).orders).toBe(0);
    });

    test("ventes : chiffre d'affaires et articles les plus vendus, remboursements exclus", async () => {
      const h = harness(make);
      const a = await h.shop.saveItem(h.guild, object({ name: "A", price: 10 }));
      const b = await h.shop.saveItem(h.guild, object({ name: "B", price: 100 }));
      await fund(h, "aiko", 1000);
      await h.shop.buy(h.guild, "aiko", a.id, 3, OUTSIDER, nextKey());
      await h.shop.buy(h.guild, "aiko", b.id, 1, OUTSIDER, nextKey());

      const sales = await h.store.sales(h.guild, new Date(now.getTime() - DAY));

      expect(sales.revenue).toBe(130);
      expect(sales.orders).toBe(2);
      expect(sales.units).toBe(4);
      expect(sales.top.map((row) => row.name)).toEqual(["B", "A"]);
    });

    test("circuit fermé : acheter, revendre et utiliser ne créent ni ne détruisent de pièces", async () => {
      const h = harness(make);
      const item = await h.shop.saveItem(h.guild, object({ price: 100, sellable: true }));
      const chest = await h.shop.saveItem(h.guild, {
        name: "Coffre",
        kind: "consumable",
        price: 50,
        effect: { type: "money", min: 10, max: 20 },
      });
      await fund(h, "aiko", 1000);
      const held = async () => {
        const pools = await h.economy.pools(h.guild);
        const account = await h.economy.getAccount(h.guild, "aiko");

        return pools.reserve + pools.casino + pools.jackpot + account.wallet + account.bank;
      };
      const total = await held();

      await h.shop.buy(h.guild, "aiko", item.id, 3, OUTSIDER, nextKey());
      await h.shop.buy(h.guild, "aiko", chest.id, 1, OUTSIDER, nextKey());
      await h.shop.sell(h.guild, "aiko", item.id, 2, nextKey());
      await h.shop.use(h.guild, "aiko", chest.id, nextKey());

      expect(await held()).toBe(total);
    });
  });
}
