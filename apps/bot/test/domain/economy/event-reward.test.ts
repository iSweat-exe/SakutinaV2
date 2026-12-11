import { expect, test } from "bun:test";

import { MemoryEconomyStore } from "@/database/in-memory/memory-economy-store.ts";
import { EconomyService } from "@/domain/economy/economy-service.ts";

const G = "g";

function setup() {
  const service = new EconomyService(new MemoryEconomyStore());

  return {
    service,
    total: async () => {
      const pools = await service.pools(G);
      const a = (await service.getAccount(G, "a")).wallet + (await service.getAccount(G, "b")).wallet;

      return pools.reserve + pools.casino + pools.jackpot + a;
    },
  };
}

test("un gain d'événement est payé par la réserve : aucune pièce n'est créée", async () => {
  const { service, total } = setup();
  await service.pools(G);
  const before = await total();
  const reserveBefore = (await service.pools(G)).reserve;

  expect(await service.eventReward(G, "a", 100, "event:1", 10)).toBe(100);

  expect((await service.getAccount(G, "a")).wallet).toBe(100);
  expect((await service.pools(G)).reserve).toBe(reserveBefore - 100);
  expect(await total()).toBe(before);
});

test("le même événement ne paie qu'une fois", async () => {
  const { service } = setup();

  await service.eventReward(G, "a", 100, "event:1", 10);
  await service.eventReward(G, "a", 100, "event:1", 10);

  expect((await service.getAccount(G, "a")).wallet).toBe(100);
});

test("les gains partagent le budget des salaires du jour : épuisé, plus rien n'est versé", async () => {
  const { service } = setup();
  // Réserve de 900 000 et budget de 1 ‰ : 900 pièces par jour pour tous les salaires et gains.
  const budget = Math.floor(((await service.pools(G)).reserve * 1) / 1000);

  expect(await service.eventReward(G, "a", budget - 100, "event:1", 1)).toBe(budget - 100);
  expect(await service.eventReward(G, "b", 500, "event:2", 1)).toBe(100);
  expect(await service.eventReward(G, "a", 500, "event:3", 1)).toBe(0);
  expect((await service.getAccount(G, "a")).wallet).toBe(budget - 100);
});

test("budget nul, montant nul : rien", async () => {
  const { service } = setup();

  expect(await service.eventReward(G, "a", 100, "event:1", 0)).toBe(0);
  expect(await service.eventReward(G, "a", 0, "event:2", 10)).toBe(0);
  expect((await service.getAccount(G, "a")).wallet).toBe(0);
});
