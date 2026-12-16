import { PGlite } from "@electric-sql/pglite";
import { afterAll, describe, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import { MemoryEconomyStore } from "@/database/in-memory/memory-economy-store.ts";
import { MemoryProfessionStore } from "@/database/in-memory/memory-profession-store.ts";
import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { PostgresEconomyStore } from "@/database/postgres/repositories/postgres-economy-store.ts";
import { PostgresProfessionStore } from "@/database/postgres/repositories/postgres-profession-store.ts";
import { EconomyError } from "@/domain/economy/economy-error.ts";
import { EconomyService } from "@/domain/economy/economy-service.ts";
import type { EconomyStore } from "@/domain/economy/economy-store.ts";
import { FarmingService } from "@/domain/professions/farming-service.ts";
import { cropOf, seedIdOf } from "@/domain/professions/farming.ts";
import { FishingService } from "@/domain/professions/fishing-service.ts";
import { BAIT_ID, BITE_WINDOW_MS } from "@/domain/professions/fishing.ts";
import { ProfessionError } from "@/domain/professions/profession-error.ts";
import { ProfessionService } from "@/domain/professions/profession-service.ts";
import type { ProfessionStore } from "@/domain/professions/profession-store.ts";
import { PROFESSIONS } from "@/domain/professions/catalog.ts";

const pglite = new PGlite();
const database = drizzle(pglite) as unknown as Database;
await migrate(database);
afterAll(async () => {
  await pglite.close();
});

let now = new Date("2026-11-04T12:00:00.000Z");
const clock = () => now;
const advance = (ms: number) => {
  now = new Date(now.getTime() + ms);
};

type Harness = Readonly<{
  economy: EconomyService;
  professions: ProfessionService;
  farming: FarmingService;
  fishing: FishingService;
  store: ProfessionStore;
  guild: string;
}>;

const variants: [string, () => { economyStore: EconomyStore; store: ProfessionStore }][] = [
  [
    "mémoire",
    () => {
      const economyStore = new MemoryEconomyStore();

      return { economyStore, store: new MemoryProfessionStore(economyStore) };
    },
  ],
  ["PostgreSQL (PGlite)", () => ({ economyStore: new PostgresEconomyStore(database), store: new PostgresProfessionStore(database) })],
];

let counter = 0;
let key = 0;
const nextKey = (): string => `k-${(key += 1)}`;

function harness(make: () => { economyStore: EconomyStore; store: ProfessionStore }): Harness {
  const { economyStore, store } = make();
  counter += 1;

  return {
    economy: new EconomyService(economyStore, clock, () => 0.5),
    professions: new ProfessionService(store, clock),
    farming: new FarmingService(store, clock, () => 0.5),
    fishing: new FishingService(store, clock, () => 0),
    store,
    guild: `guild-${counter}-${crypto.randomUUID().slice(0, 8)}`,
  };
}

async function rejection<T extends Error>(promise: Promise<unknown>, type: new (...args: never[]) => T): Promise<T> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(type);

    return error as T;
  }

  throw new Error("expected the operation to be refused");
}

const fund = (h: Harness, member: string, amount: number) => h.economy.grantStartingBalance(h.guild, member, amount);

describe("catalogue", () => {
  test("les identifiants de ressources sont uniques entre tous les métiers", () => {
    const ids = PROFESSIONS.flatMap((profession) => profession.items.map((item) => item.id));

    expect(new Set(ids).size).toBe(ids.length);
  });
});

for (const [label, make] of variants) {
  describe(`métiers — ${label}`, () => {
    test("débloquer un métier coûte son prix, qui retourne à la réserve ; deux fois est refusé", async () => {
      const h = harness(make);

      await fund(h, "aiko", 1_000);
      const before = await h.economy.pools(h.guild);
      const result = await h.professions.unlock(h.guild, "aiko", "farming", nextKey());

      expect(result.result?.price).toBe(600);
      expect((await h.economy.pools(h.guild)).reserve).toBe(before.reserve + 600);
      expect((await h.professions.overview(h.guild, "aiko")).find((entry) => entry.professionId === "farming")?.unlocked).toBe(true);
      expect((await rejection(h.professions.unlock(h.guild, "aiko", "farming", nextKey()), ProfessionError)).code).toBe("already_unlocked");
    });

    test("sans assez d'argent rien n'est débloqué", async () => {
      const h = harness(make);

      await fund(h, "aiko", 100);
      await rejection(h.professions.unlock(h.guild, "aiko", "farming", nextKey()), EconomyError);
      expect((await h.professions.overview(h.guild, "aiko")).every((entry) => !entry.unlocked)).toBe(true);
    });

    test("rejouer la même requête (même clé) ne débite ni ne débloque deux fois", async () => {
      const h = harness(make);
      const replay = nextKey();

      await fund(h, "aiko", 2_000);
      await h.professions.unlock(h.guild, "aiko", "fishing", replay);
      const again = await h.professions.unlock(h.guild, "aiko", "fishing", replay);

      expect(again.replayed).toBe(true);
      expect((await h.economy.pools(h.guild)).reserve).toBeGreaterThan(0);
    });

    test("acheter des graines exige le métier, débite le membre et remplit l'inventaire", async () => {
      const h = harness(make);

      await fund(h, "aiko", 2_000);
      expect((await rejection(h.professions.buy(h.guild, "aiko", seedIdOf("wheat"), 3, nextKey()), ProfessionError)).code).toBe(
        "not_unlocked",
      );

      await h.professions.unlock(h.guild, "aiko", "farming", nextKey());
      const bought = await h.professions.buy(h.guild, "aiko", seedIdOf("wheat"), 3, nextKey());

      expect(bought.result?.cost).toBe(60);
      expect((await h.professions.inventory(h.guild, "aiko")).stacks.find((stack) => stack.item.id === seedIdOf("wheat"))?.quantity).toBe(
        3,
      );
      expect((await rejection(h.professions.buy(h.guild, "aiko", seedIdOf("pumpkin"), 1, nextKey()), ProfessionError)).code).toBe(
        "level_required",
      );
      expect((await rejection(h.professions.buy(h.guild, "aiko", "wheat", 1, nextKey()), ProfessionError)).code).toBe("unknown_item");
      expect((await rejection(h.professions.buy(h.guild, "aiko", seedIdOf("wheat"), 0, nextKey()), ProfessionError)).code).toBe(
        "invalid_quantity",
      );
    });

    test("de la graine à la vente : la culture rapporte un profit payé par la réserve", async () => {
      const h = harness(make);

      await fund(h, "aiko", 2_000);
      await h.professions.unlock(h.guild, "aiko", "farming", nextKey());
      await h.professions.buy(h.guild, "aiko", seedIdOf("wheat"), 3, nextKey());
      await h.farming.plant(h.guild, "aiko", "wheat");
      expect((await rejection(h.farming.harvest(h.guild, "aiko"), ProfessionError)).code).toBe("nothing_ready");

      advance(cropOf("wheat")!.growMs);
      const harvest = await h.farming.harvest(h.guild, "aiko");

      expect(harvest.gathered.get("wheat")).toBe(12);
      expect(harvest.xp).toBeGreaterThan(0);

      const reserveBefore = (await h.economy.pools(h.guild)).reserve;
      const sale = await h.professions.sell(h.guild, "aiko", "wheat", "all", nextKey());

      expect(sale.result?.quote.quantity).toBe(12);
      expect(sale.result?.quote.total).toBeGreaterThan(60);
      expect((await h.economy.pools(h.guild)).reserve).toBe(reserveBefore - sale.result!.quote.total);
      expect((await h.professions.inventory(h.guild, "aiko")).stacks).toHaveLength(0);
    });

    test("vendre beaucoup d'une denrée baisse son prix pour tout le serveur, puis il remonte avec le temps", async () => {
      const h = harness(make);

      await fund(h, "aiko", 5_000);
      await fund(h, "mei", 5_000);
      await h.professions.unlock(h.guild, "aiko", "fishing", nextKey());
      const priceOf = async (itemId: string) =>
        (await h.professions.market(h.guild)).flatMap((entry) => entry.quotes).find((quote) => quote.item.id === itemId)!.price;

      expect(await priceOf("carp")).toBe(9);

      // Le stock est créé directement : seul le prix nous intéresse ici.
      for (let round = 0; round < 8; round += 1) {
        await h.store.act(h.guild, "aiko", now, () => ({ writes: { inventory: [{ itemId: "carp", delta: 50 }] }, result: null }));
        await h.professions.sell(h.guild, "aiko", "carp", "all", nextKey());
      }

      const flooded = await priceOf("carp");

      expect(flooded).toBeLessThan(9);
      expect(await priceOf("koi")).toBeGreaterThan(300);

      advance(3 * 24 * 3_600_000);
      expect(await priceOf("carp")).toBeGreaterThan(flooded);
    });

    test("une vente ne peut pas retirer plus de 2 % de la réserve", async () => {
      const h = harness(make);

      await fund(h, "aiko", 1_000);
      await h.professions.unlock(h.guild, "aiko", "fishing", nextKey());
      const reserve = (await h.economy.pools(h.guild)).reserve;

      await h.store.act(h.guild, "aiko", now, () => ({ writes: { inventory: [{ itemId: "koi", delta: 400 }] }, result: null }));
      const sale = await h.professions.sell(h.guild, "aiko", "koi", "all", nextKey());

      expect(sale.result!.quote.total).toBeLessThanOrEqual(Math.floor((reserve * 2) / 100));
      expect(sale.result!.quote.quantity).toBeLessThan(400);
      expect((await rejection(h.professions.sell(h.guild, "aiko", "koi", 300, nextKey()), ProfessionError)).code).toBe("payout_limit");
    });

    test("on ne vend pas ce qu'on n'a pas, ni un intrant", async () => {
      const h = harness(make);

      await fund(h, "aiko", 2_000);
      await h.professions.unlock(h.guild, "aiko", "farming", nextKey());

      expect((await rejection(h.professions.sell(h.guild, "aiko", "wheat", 1, nextKey()), ProfessionError)).code).toBe("not_enough_items");
      expect((await rejection(h.professions.sell(h.guild, "aiko", seedIdOf("wheat"), 1, nextKey()), ProfessionError)).code).toBe(
        "unknown_item",
      );
    });

    test("la pêche : lancer, mordre, remonter, vendre", async () => {
      const h = harness(make);

      await fund(h, "aiko", 2_000);
      await h.professions.unlock(h.guild, "aiko", "fishing", nextKey());
      await h.professions.buy(h.guild, "aiko", BAIT_ID, 2, nextKey());

      const cast = await h.fishing.cast(h.guild, "aiko");

      expect(cast.baitLeft).toBe(1);
      expect((await rejection(h.fishing.cast(h.guild, "aiko"), ProfessionError)).code).toBe("cast_active");
      expect(await h.fishing.attach(h.guild, "aiko", "chan", "msg")).toBe(true);

      advance(cast.biteAt.getTime() - now.getTime());
      expect(await h.fishing.bite(h.guild, "aiko")).not.toBeNull();
      advance(1_000);

      const reeled = await h.fishing.reel(h.guild, "aiko");

      expect(reeled.kind).toBe("caught");
      // Le double clic ne donne pas un second poisson.
      expect((await h.fishing.reel(h.guild, "aiko")).kind).toBe("none");
      expect(await h.fishing.expire(h.guild, "aiko")).toBe(false);
      expect((await h.professions.inventory(h.guild, "aiko")).stacks.filter((stack) => stack.item.id !== BAIT_ID)).toHaveLength(1);
    });

    test("deux joueurs pêchent en même temps sans se gêner", async () => {
      const h = harness(make);

      for (const member of ["aiko", "mei"]) {
        await fund(h, member, 2_000);
        await h.professions.unlock(h.guild, member, "fishing", nextKey());
        await h.professions.buy(h.guild, member, BAIT_ID, 1, nextKey());
      }

      const [first, second] = await Promise.all([h.fishing.cast(h.guild, "aiko"), h.fishing.cast(h.guild, "mei")]);

      expect(first.baitLeft).toBe(0);
      expect(second.baitLeft).toBe(0);
    });

    test("le balayage reprend une ligne perdue : appât rendu si la touche n'est jamais venue, poisson échappé si la fenêtre n'a pas été refermée", async () => {
      const h = harness(make);

      await fund(h, "aiko", 2_000);
      await fund(h, "mei", 2_000);

      for (const member of ["aiko", "mei"]) {
        await h.professions.unlock(h.guild, member, "fishing", nextKey());
        await h.professions.buy(h.guild, member, BAIT_ID, 1, nextKey());
      }

      const lost = await h.fishing.cast(h.guild, "aiko");
      const open = await h.fishing.cast(h.guild, "mei");

      await h.fishing.attach(h.guild, "aiko", "c", "m1");
      await h.fishing.attach(h.guild, "mei", "c", "m2");
      advance(open.biteAt.getTime() - now.getTime());
      await h.fishing.bite(h.guild, "mei");
      advance(BITE_WINDOW_MS + 60_000);

      const settled = (await h.fishing.sweep()).filter((entry) => entry.guildId === h.guild);

      expect(settled.map((entry) => [entry.memberId, entry.kind]).sort()).toEqual([
        ["aiko", "abandoned"],
        ["mei", "escaped"],
      ]);
      expect(settled.find((entry) => entry.memberId === "aiko")?.messageId).toBe("m1");
      expect(lost.baitLeft).toBe(0);
      expect((await h.professions.inventory(h.guild, "aiko")).stacks.find((stack) => stack.item.id === BAIT_ID)?.quantity).toBe(1);
      expect((await h.fishing.sweep()).filter((entry) => entry.guildId === h.guild)).toHaveLength(0);
    });

    test("après un redémarrage, toutes les lignes à l'eau sont abandonnées et l'appât est rendu", async () => {
      const h = harness(make);

      await fund(h, "aiko", 2_000);
      await h.professions.unlock(h.guild, "aiko", "fishing", nextKey());
      await h.professions.buy(h.guild, "aiko", BAIT_ID, 1, nextKey());
      await h.fishing.cast(h.guild, "aiko");

      const settled = await h.fishing.recover();

      expect(settled.some((entry) => entry.memberId === "aiko" && entry.kind === "abandoned")).toBe(true);
      expect((await h.professions.inventory(h.guild, "aiko")).stacks.find((stack) => stack.item.id === BAIT_ID)?.quantity).toBe(1);
    });

    test("/me forget efface accès, stocks, parcelles et ligne, et purge les lignes terminées", async () => {
      const h = harness(make);

      await fund(h, "aiko", 2_000);
      await h.professions.unlock(h.guild, "aiko", "farming", nextKey());
      await h.professions.buy(h.guild, "aiko", seedIdOf("wheat"), 2, nextKey());
      await h.farming.plant(h.guild, "aiko", "wheat");
      await h.professions.forget(h.guild, "aiko");

      expect((await h.professions.overview(h.guild, "aiko")).every((entry) => !entry.unlocked)).toBe(true);
      expect((await h.professions.inventory(h.guild, "aiko")).stacks).toHaveLength(0);
      expect((await h.store.state(h.guild, "aiko")).plots).toHaveLength(0);

      await h.professions.unlock(h.guild, "aiko", "fishing", nextKey());
      await h.professions.buy(h.guild, "aiko", BAIT_ID, 1, nextKey());
      await h.fishing.cast(h.guild, "aiko");
      await h.fishing.abandon(h.guild, "aiko");
      advance(2 * 24 * 3_600_000);

      expect(await h.professions.purgeFinished(new Date(now.getTime() - 24 * 3_600_000))).toBeGreaterThanOrEqual(1);
    });
  });
}
