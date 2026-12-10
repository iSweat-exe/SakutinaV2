import { expect, test } from "bun:test";

import { MemoryQuoteStore } from "@/database/in-memory/memory-quote-store.ts";
import {
  QUOTE_FRESH_MS,
  QUOTE_TRADE_MAX_AGE_MS,
  dayChangePercent,
  plausibleAgainst,
  validCents,
  type QuoteSource,
  type SourceQuote,
} from "@/domain/market/nasdaq.ts";
import { purchaseCost, saleProceeds } from "@/domain/economy/economy-rules.ts";
import { QuoteService } from "@/domain/market/quote-service.ts";

function source(name: string, answer: () => SourceQuote | null | Promise<SourceQuote | null> | never) {
  const calls = { count: 0 };
  const instance: QuoteSource = { name, fetch: async () => (calls.count++, await answer()) };

  return { instance, calls };
}

const quote = (priceCents: number, from = "a"): SourceQuote => ({ priceCents, previousCloseCents: null, source: from });

function setup(...sources: QuoteSource[]) {
  const clock = { now: Date.UTC(2026, 11, 4, 15, 0, 0) };
  const store = new MemoryQuoteStore();

  return { clock, store, service: new QuoteService(sources, store, "QQQ", () => clock.now) };
}

test("la première source qui répond gagne, les suivantes ne sont pas appelées", async () => {
  const a = source("a", () => quote(44_190, "a"));
  const b = source("b", () => quote(1, "b"));
  const { service } = setup(a.instance, b.instance);

  expect(await service.refresh()).toMatchObject({ priceCents: 44_190, source: "a", symbol: "QQQ" });
  expect(b.calls.count).toBe(0);
});

test("une source en panne, hors format ou qui lève : la suivante prend le relais", async () => {
  const down = source("down", () => null);
  const broken = source("broken", () => {
    throw new Error("boom");
  });
  const nonsense = source("nonsense", () => quote(-5, "nonsense"));
  const fractional = source("fractional", () => quote(441.9, "fractional"));
  const good = source("good", () => quote(44_190, "good"));
  const { service, store } = setup(down.instance, broken.instance, nonsense.instance, fractional.instance, good.instance);

  expect(await service.refresh()).toMatchObject({ priceCents: 44_190, source: "good" });
  expect((await store.latest("QQQ"))?.source).toBe("good");
});

test("toutes les sources en panne : null, et le dernier cours connu est conservé", async () => {
  const flaky = { up: true };
  const a = source("a", () => (flaky.up ? quote(44_190) : null));
  const { service, store, clock } = setup(a.instance);
  await service.refresh();
  flaky.up = false;
  clock.now += QUOTE_FRESH_MS + 1;

  expect(await service.refresh()).toBeNull();
  expect(await service.current()).toMatchObject({ priceCents: 44_190 });
  expect((await store.latest("QQQ"))?.priceCents).toBe(44_190);
});

test("un cours de moins d'une minute est servi sans relire ; au-delà, il est relu", async () => {
  const a = source("a", () => quote(44_190));
  const { service, clock } = setup(a.instance);

  await service.current();
  clock.now += QUOTE_FRESH_MS - 1;
  await service.current();
  expect(a.calls.count).toBe(1);

  clock.now += 2;
  await service.current();
  expect(a.calls.count).toBe(2);
});

test("dix lectures simultanées ne font qu'une requête", async () => {
  const gate = Promise.withResolvers<void>();
  const a = source("a", async () => {
    await gate.promise;

    return quote(44_190);
  });
  const { service } = setup(a.instance);

  const reads = Array.from({ length: 10 }, () => service.current());
  gate.resolve();
  const all = await Promise.all(reads);

  expect(a.calls.count).toBe(1);
  expect(new Set(all.map((read) => read?.priceCents))).toEqual(new Set([44_190]));
});

test("un cours aberrant (plus de 30 % d'écart en peu de temps) est refusé, le suivant essayé", async () => {
  const answers = [44_190, 80_000];
  const a = source("a", () => quote(answers.shift()!, "a"));
  const b = source("b", () => quote(44_500, "b"));
  const { service, clock } = setup(a.instance, b.instance);
  await service.refresh();
  clock.now += QUOTE_FRESH_MS + 1;

  expect(await service.refresh()).toMatchObject({ priceCents: 44_500, source: "b" });
});

test("après trois jours sans cours, l'écart n'est plus jugé : le marché a pu bouger", () => {
  const old = { symbol: "QQQ", priceCents: 40_000, previousCloseCents: null, source: "a", fetchedAt: new Date(0) };

  expect(plausibleAgainst(80_000, old, 2 * 24 * 3_600_000)).toBe(false);
  expect(plausibleAgainst(80_000, old, 4 * 24 * 3_600_000)).toBe(true);
  expect(plausibleAgainst(52_000, old, 3_600_000)).toBe(true);
  expect(plausibleAgainst(80_000, null, 0)).toBe(true);
});

test("tradable : un cours de 15 minutes au plus, jamais un cours absent", async () => {
  const a = source("a", () => quote(44_190));
  const { service, clock } = setup(a.instance);
  const fresh = (await service.refresh())!;

  expect(service.tradable(null)).toBe(false);
  expect(service.tradable(fresh)).toBe(true);
  clock.now += QUOTE_TRADE_MAX_AGE_MS;
  expect(service.tradable(fresh)).toBe(true);
  clock.now += 1;
  expect(service.tradable(fresh)).toBe(false);
});

test("validCents, coût d'achat et produit de vente : arrondis au profit du serveur, 1 % de frais", () => {
  expect(validCents(44_190)).toBe(true);
  expect([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2e9, "5"].some((value) => validCents(value))).toBe(false);

  // 3 × 441,90 = 1 325,70 : achat arrondi à 1 326, frais 14 ; vente arrondie à 1 325, frais 13.
  expect(purchaseCost(3, 44_190)).toEqual({ value: 1_326, fee: 14, cost: 1_340 });
  expect(saleProceeds(3, 44_190)).toEqual({ value: 1_325, fee: 13, proceeds: 1_312 });
  // Acheter puis revendre au même cours ne rapporte jamais.
  for (const price of [1, 99, 12_345, 44_190, 999_999]) {
    for (const count of [1, 2, 7, 50]) {
      expect(saleProceeds(count, price).proceeds).toBeLessThanOrEqual(purchaseCost(count, price).cost);
    }
  }
});

test("variation du jour : en pour cent, null sans clôture précédente", () => {
  expect(dayChangePercent({ priceCents: 44_190, previousCloseCents: 43_750, source: "x" })).toBeCloseTo(1.0057, 3);
  expect(dayChangePercent({ priceCents: 43_000, previousCloseCents: 43_750, source: "x" })).toBeLessThan(0);
  expect(dayChangePercent({ priceCents: 44_190, previousCloseCents: null, source: "x" })).toBeNull();
});
