import { expect, test } from "bun:test";

import { MemoryEconomyStore } from "@/database/in-memory/memory-economy-store.ts";
import { EconomyError } from "@/domain/economy/economy-error.ts";
import { NASDAQ_MAX_PAYOUT_PERCENT, NASDAQ_MAX_SHARES } from "@/domain/economy/economy-rules.ts";
import { EconomyService } from "@/domain/economy/economy-service.ts";

const G = "g";
const PRICE = 44_190; // 441,90 $

function setup() {
  const service = new EconomyService(new MemoryEconomyStore());
  const total = async () => {
    const pools = await service.pools(G);
    const members = (await Promise.all(["a", "b"].map((id) => service.getAccount(G, id)))).reduce(
      (sum, account) => sum + account.wallet + account.bank,
      0,
    );

    return pools.reserve + pools.casino + pools.jackpot + members;
  };

  return { service, total };
}

const codeOf = async (run: Promise<unknown>) => {
  try {
    await run;
  } catch (error) {
    return error instanceof EconomyError ? error.code : `autre:${String(error)}`;
  }

  return "aucune erreur";
};

test("acheter : valeur arrondie au profit du serveur plus 1 % de frais, tout va à la réserve", async () => {
  const { service, total } = setup();
  await service.grantStartingBalance(G, "a", 10_000);
  const before = await total();
  const reserveBefore = (await service.pools(G)).reserve;

  const trade = await service.buyNasdaq(G, "a", 3, "k1", PRICE);

  expect(trade).toMatchObject({ shares: 3, value: 1_326, fee: 14, priceCents: PRICE });
  expect(await service.getAccount(G, "a")).toMatchObject({ wallet: 10_000 - 1_340, nasdaqShares: 3 });
  expect((await service.pools(G)).reserve).toBe(reserveBefore + 1_340);
  expect(await total()).toBe(before);
});

test("vendre : valeur arrondie au profit du serveur moins 1 % de frais, la réserve paie", async () => {
  const { service, total } = setup();
  await service.grantStartingBalance(G, "a", 10_000);
  await service.buyNasdaq(G, "a", 3, "k1", PRICE);
  const before = await total();
  const walletBefore = (await service.getAccount(G, "a")).wallet;
  const reserveBefore = (await service.pools(G)).reserve;

  const trade = await service.sellNasdaq(G, "a", 3, "k2", PRICE);

  expect(trade).toMatchObject({ shares: 3, value: 1_325, fee: 13 });
  expect(await service.getAccount(G, "a")).toMatchObject({ wallet: walletBefore + 1_312, nasdaqShares: 0 });
  expect((await service.pools(G)).reserve).toBe(reserveBefore - 1_312);
  expect(await total()).toBe(before);
});

test("acheter puis revendre au même cours coûte toujours des frais : aucune pièce ne sort de rien", async () => {
  const { service } = setup();
  await service.grantStartingBalance(G, "a", 50_000);
  const start = (await service.getAccount(G, "a")).wallet;

  for (let round = 0; round < 5; round++) {
    await service.buyNasdaq(G, "a", 7, `b${round}`, PRICE);
    await service.sellNasdaq(G, "a", 7, `s${round}`, PRICE);
  }

  expect((await service.getAccount(G, "a")).wallet).toBeLessThan(start);
});

test("plafond de détention : jamais plus de 50 actions, rien ne change au refus", async () => {
  const { service } = setup();
  await service.grantStartingBalance(G, "a", 1_000_000);
  await service.buyNasdaq(G, "a", NASDAQ_MAX_SHARES - 1, "k1", PRICE);
  const wallet = (await service.getAccount(G, "a")).wallet;

  await expect(service.buyNasdaq(G, "a", 2, "k2", PRICE)).rejects.toMatchObject({ code: "holding_limit", details: { max: 1 } });
  expect(await service.getAccount(G, "a")).toMatchObject({ wallet, nasdaqShares: NASDAQ_MAX_SHARES - 1 });

  await service.buyNasdaq(G, "a", 1, "k3", PRICE);
  await expect(service.buyNasdaq(G, "a", 1, "k4", PRICE)).rejects.toMatchObject({ code: "holding_limit", details: { max: 0 } });
});

test("fonds insuffisants, actions absentes, nombres et cours invalides", async () => {
  const { service } = setup();
  await service.grantStartingBalance(G, "a", 500);

  expect(await codeOf(service.buyNasdaq(G, "a", 2, "k1", PRICE))).toBe("insufficient_funds");
  expect(await codeOf(service.sellNasdaq(G, "a", 1, "k2", PRICE))).toBe("shares_unavailable");
  expect(await codeOf(service.buyNasdaq(G, "a", 0, "k3", PRICE))).not.toBe("aucune erreur");
  expect(await codeOf(service.buyNasdaq(G, "a", 1.5, "k4", PRICE))).not.toBe("aucune erreur");
  expect(await codeOf(service.buyNasdaq(G, "a", 1, "k5", 0))).not.toBe("aucune erreur");
  expect(await codeOf(service.buyNasdaq(G, "a", 1, "k6", -100))).not.toBe("aucune erreur");
  expect(await service.getAccount(G, "a")).toMatchObject({ wallet: 500, nasdaqShares: 0 });
});

test("la réserve ne paie jamais plus de 2 % de son solde en une vente : refus, positions intactes, on peut vendre moins", async () => {
  const { service } = setup();
  await service.grantStartingBalance(G, "a", 100_000);
  await service.buyNasdaq(G, "a", 20, "k1", PRICE);
  const reserve = (await service.pools(G)).reserve;
  const payable = Math.floor((reserve * NASDAQ_MAX_PAYOUT_PERCENT) / 100);
  // Le cours est multiplié par 1 000 : une seule action vaut bien plus que ce que la réserve peut verser d'un coup.
  const pumped = PRICE * 1_000;

  await expect(service.sellNasdaq(G, "a", 1, "k2", pumped)).rejects.toMatchObject({
    code: "reserve_short",
    details: { available: payable },
  });
  expect((await service.getAccount(G, "a")).nasdaqShares).toBe(20);
  expect((await service.pools(G)).reserve).toBe(reserve);

  // Au cours normal (20 actions ≈ 8 750 pour 2 % de la réserve ≈ 16 000), la vente passe.
  await service.sellNasdaq(G, "a", 20, "k3", PRICE);
  expect((await service.getAccount(G, "a")).nasdaqShares).toBe(0);
});

test("une réserve presque vide ne paie presque rien : la vente est refusée plutôt que de créer de la monnaie", async () => {
  const { service } = setup();
  await service.grantStartingBalance(G, "a", 1_000_000);
  await service.buyNasdaq(G, "a", NASDAQ_MAX_SHARES, "k1", PRICE);

  await expect(service.sellNasdaq(G, "a", NASDAQ_MAX_SHARES, "k2", PRICE)).rejects.toMatchObject({ code: "reserve_short" });
  expect((await service.pools(G)).reserve).toBeGreaterThanOrEqual(0);
});

test("la même interaction rejouée n'échange qu'une fois", async () => {
  const { service } = setup();
  await service.grantStartingBalance(G, "a", 10_000);

  const first = await service.buyNasdaq(G, "a", 2, "same", PRICE);
  const second = await service.buyNasdaq(G, "a", 2, "same", PRICE);

  expect(first.replayed).toBe(false);
  expect(second.replayed).toBe(true);
  expect((await service.getAccount(G, "a")).nasdaqShares).toBe(2);
});

test("les actions Nasdaq et les actions Casino sont deux positions distinctes, par serveur", async () => {
  const { service } = setup();
  await service.grantStartingBalance(G, "a", 10_000);
  await service.grantStartingBalance("autre", "a", 10_000);

  await service.buyNasdaq(G, "a", 2, "k1", PRICE);
  await service.buyShares(G, "a", 3, "k2");

  expect(await service.getAccount(G, "a")).toMatchObject({ nasdaqShares: 2, shares: 3 });
  expect(await service.getAccount("autre", "a")).toMatchObject({ nasdaqShares: 0, shares: 0 });
});
