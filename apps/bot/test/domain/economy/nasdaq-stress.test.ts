import { expect, test } from "bun:test";

import { MemoryEconomyStore } from "@/database/in-memory/memory-economy-store.ts";
import { EconomyError } from "@/domain/economy/economy-error.ts";
import { EconomyService } from "@/domain/economy/economy-service.ts";
import { simulateNasdaq } from "../../support/nasdaq-stress.ts";

// Audit de l'action Nasdaq contre le circuit fermé : voir docs/nasdaq-audit.md. Ces tests gardent ses conclusions.

const BUY = 60_000; // 600 $
const WHALES = { members: 20, wallet: 30_300, buyCents: BUY };

test("le circuit reste fermé dans tous les scénarios : la masse monétaire ne bouge pas, hausse comme baisse", async () => {
  for (const sellCents of [30_000, 60_000, 78_000, 120_000, 240_000]) {
    for (const chunk of [1, 7, 50]) {
      const result = await simulateNasdaq({ ...WHALES, sellCents, chunk });

      expect(result.held, `vendre à ${sellCents} par ordres de ${chunk}`).toBe(result.supply);
      expect(result.reserveAfterSales).toBeGreaterThanOrEqual(0);
    }
  }
});

test("au même cours, acheter puis tout revendre coûte des frais aux détenteurs, jamais à la réserve", async () => {
  const result = await simulateNasdaq({ ...WHALES, sellCents: BUY, chunk: 1 });

  // Les frais restent à la réserve : les détenteurs reprennent moins que ce qu'ils ont versé.
  expect(result.paidOut).toBeLessThan(result.reserveAfterBuys - (result.reserveBefore - WHALES.members * WHALES.wallet));
});

test("un cours qui baisse enrichit la réserve : les détenteurs perdent ce que le marché leur prend", async () => {
  const result = await simulateNasdaq({ ...WHALES, sellCents: 30_000, chunk: 1 });

  expect(result.reserveAfterSales).toBeGreaterThan(result.reserveBefore - WHALES.members * WHALES.wallet);
  // Les détenteurs reprennent moins que ce qu'ils ont versé à l'achat.
  expect(result.paidOut).toBeLessThan(result.reserveAfterBuys - (result.reserveBefore - WHALES.members * WHALES.wallet));
  expect(result.stuckShares).toBe(0);
});

test("limite connue : une vente de 50 actions refusée par le plafond de 2 % passe en ordres d'une action, et la réserve se vide presque", async () => {
  const whole = await simulateNasdaq({ ...WHALES, sellCents: 78_000, chunk: 50 });
  const split = await simulateNasdaq({ ...WHALES, sellCents: 78_000, chunk: 1 });

  // Ordres de 50 : plus aucun paiement, les actions restent bloquées.
  expect(whole.paidOut).toBe(0);
  expect(whole.stuckShares).toBe(whole.shares);
  // Ordres d'une action : le plafond par vente se contourne, la réserve perd plus de 80 % de son solde.
  expect(split.paidOut).toBeGreaterThan(700_000);
  expect(split.reserveAfterSales).toBeLessThan(split.reserveAfterBuys * 0.2);
});

test("la réserve ne paie jamais au-delà de son solde, même si le cours double", async () => {
  const result = await simulateNasdaq({ members: 50, wallet: 12_000, buyCents: BUY, sellCents: 120_000, chunk: 1 });

  expect(result.reserveAfterSales).toBeGreaterThanOrEqual(0);
  expect(result.paidOut).toBeLessThanOrEqual(result.reserveAfterBuys);
  expect(result.held).toBe(result.supply);
});

test("tirages aléatoires : après des centaines d'ordres à des cours qui varient, rien n'est créé ni perdu et aucun solde n'est négatif", async () => {
  const store = new MemoryEconomyStore();
  const service = new EconomyService(store);
  const ids = Array.from({ length: 15 }, (_, index) => `m${index}`);
  let seed = 7;
  const random = () => ((seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648) / 2_147_483_648);
  let price = BUY;

  for (const id of ids) {
    await service.grantStartingBalance("g", id, 9_000);
  }

  for (let step = 0; step < 600; step += 1) {
    price = Math.max(1_000, Math.round(price * (1 + (random() - 0.5) * 0.06)));
    const id = ids[Math.floor(random() * ids.length)]!;
    const count = 1 + Math.floor(random() * 6);

    try {
      await (random() < 0.5 ? service.buyNasdaq("g", id, count, `k${step}`, price) : service.sellNasdaq("g", id, count, `k${step}`, price));
    } catch (error) {
      if (!(error instanceof EconomyError)) {
        throw error;
      }
    }
  }

  const pools = await service.pools("g");

  expect(store.moneyHeld("g")).toBe(store.moneySupply("g"));
  expect(pools.reserve).toBeGreaterThanOrEqual(0);

  for (const id of ids) {
    const account = await service.getAccount("g", id);

    expect(account.wallet).toBeGreaterThanOrEqual(0);
    expect(account.nasdaqShares).toBeGreaterThanOrEqual(0);
  }
});
