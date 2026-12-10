import { expect, test } from "bun:test";

import { MemoryEconomyStore } from "@/database/in-memory/memory-economy-store.ts";
import { EconomyService } from "@/domain/economy/economy-service.ts";

const G = "g";

function setup() {
  const store = new MemoryEconomyStore();
  const service = new EconomyService(store, () => new Date("2026-12-01T10:00:00Z"));

  return { service };
}

test("une récompense de progression est payée par la réserve, avec sa raison au grand livre", async () => {
  const { service } = setup();
  const reserveBefore = (await service.pools(G)).reserve;

  expect(await service.payReward(G, "a", 250, "level:g:a:2", "level:2")).toBe(250);

  expect((await service.getAccount(G, "a")).wallet).toBe(250);
  expect((await service.pools(G)).reserve).toBe(reserveBefore - 250);
  expect(await service.history(G, "a")).toMatchObject([{ kind: "earn", amount: 250, reason: "level:2" }]);
});

test("la même clé ne paie qu'une fois ; un montant nul ne paie rien", async () => {
  const { service } = setup();

  await service.payReward(G, "a", 100, "k", "achievement:first");
  await service.payReward(G, "a", 100, "k", "achievement:first");
  expect(await service.payReward(G, "a", 0, "z", "quest:x")).toBe(0);

  expect((await service.getAccount(G, "a")).wallet).toBe(100);
});

test("jamais plus que ce que la réserve contient", async () => {
  const { service } = setup();
  const { reserve } = await service.pools(G);

  expect(await service.payReward(G, "a", reserve + 1_000, "big", "job:miner:1")).toBe(reserve);
  expect((await service.pools(G)).reserve).toBe(0);
  expect(await service.payReward(G, "b", 10, "more", "job:miner:2")).toBe(0);
});
