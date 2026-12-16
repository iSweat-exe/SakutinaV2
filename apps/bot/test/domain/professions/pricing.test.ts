import { expect, test } from "bun:test";

import { pressureAt, pricePercent, quoteSale, saturation, unitPrice } from "@/domain/professions/pricing.ts";
import { PRESSURE_HALF_LIFE_MS, PRESSURE_PER_UNIT_MILLI } from "@/domain/professions/profession-rules.ts";

const T0 = new Date("2026-06-01T12:00:00Z");

test("un marché calme paie le prix de base", () => {
  expect(pricePercent(0, [0, 0])).toBe(100);
  expect(unitPrice(20, 100)).toBe(20);
});

test("le prix reste toujours entre 50 % et 150 % de la base", () => {
  for (const own of [0, 1_000, 25_000, 1_000_000, Number.MAX_SAFE_INTEGER / 4]) {
    for (const neighbour of [0, 25_000, 10_000_000]) {
      const percent = pricePercent(own, [neighbour, neighbour]);

      expect(percent).toBeGreaterThanOrEqual(50);
      expect(percent).toBeLessThanOrEqual(150);
    }
  }

  expect(pricePercent(10_000_000, [0])).toBe(50);
  expect(pricePercent(0, [10_000_000])).toBe(150);
});

test("vendre beaucoup d'une denrée la fait baisser, et monter ses voisines", () => {
  const dumped = quoteSale(100, 0, [0], 100).pressureAfterMilli;

  expect(pricePercent(dumped, [0])).toBeLessThan(pricePercent(0, [0]));
  expect(pricePercent(0, [dumped])).toBeGreaterThan(pricePercent(0, [0]));
});

test("la pression retombe de moitié toutes les 8 heures, jusqu'à disparaître", () => {
  const entry = { pressureMilli: 40_000, updatedAt: T0 };

  expect(pressureAt(entry, T0)).toBe(40_000);
  expect(pressureAt(entry, new Date(T0.getTime() + PRESSURE_HALF_LIFE_MS))).toBe(20_000);
  expect(pressureAt(entry, new Date(T0.getTime() + 20 * PRESSURE_HALF_LIFE_MS))).toBe(0);
  expect(pressureAt(undefined, T0)).toBe(0);
  // Une horloge qui recule ne fait jamais monter la pression.
  expect(pressureAt(entry, new Date(T0.getTime() - 1_000))).toBe(40_000);
});

test("le prix revient vers sa base quand on cesse de vendre", () => {
  const entry = { pressureMilli: quoteSale(100, 0, [0], 200).pressureAfterMilli, updatedAt: T0 };
  const later = (hours: number) => pricePercent(pressureAt(entry, new Date(T0.getTime() + hours * 3_600_000)), [0]);

  expect(later(0)).toBeLessThan(later(8));
  expect(later(8)).toBeLessThan(later(24));
  expect(later(72)).toBeGreaterThanOrEqual(99);
});

test("la saturation croît sans jamais atteindre 1", () => {
  expect(saturation(0)).toBe(0);
  expect(saturation(-5)).toBe(0);
  expect(saturation(25_000)).toBe(0.5);
  expect(saturation(1e12)).toBeLessThan(1);
});

test("vendre d'un coup un gros stock rapporte moins que le prix de base multiplié", () => {
  const quote = quoteSale(100, 0, [0], 100);

  expect(quote.quantity).toBe(100);
  expect(quote.total).toBeLessThan(100 * 100);
  expect(quote.lastUnit).toBeLessThan(quote.firstUnit);
  expect(quote.pressureAfterMilli).toBe(100 * PRESSURE_PER_UNIT_MILLI);
});

test("`maxTotal` arrête la vente avant l'unité qui dépasserait le plafond", () => {
  const quote = quoteSale(100, 0, [0], 10, 350);

  expect(quote.quantity).toBe(3);
  expect(quote.total).toBeLessThanOrEqual(350);
  expect(quoteSale(100, 0, [0], 10, 50).quantity).toBe(0);
});

test("une denrée vaut toujours au moins 1", () => {
  expect(unitPrice(1, 50)).toBe(1);
});
