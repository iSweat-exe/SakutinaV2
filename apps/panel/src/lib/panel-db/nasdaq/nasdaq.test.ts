import { expect, test } from "bun:test";
import { nasdaqChange, parseNasdaq, parseNasdaqCandles } from "./nasdaq-schema";

const row = {
  symbol: "QQQ",
  price_cents: 44_190,
  previous_close_cents: 43_750,
  source: "yahoo",
  fetched_at: "2026-12-04T15:00:00+00:00",
  holders: 3,
  shares_held: 15,
  value_held: 6_628,
};

test("parseNasdaq accepte la forme de la fonction SQL", () => {
  expect(parseNasdaq(row)).toEqual({
    symbol: "QQQ",
    priceCents: 44_190,
    previousCloseCents: 43_750,
    source: "yahoo",
    fetchedAt: Date.parse("2026-12-04T15:00:00Z"),
    holders: 3,
    sharesHeld: 15,
    valueHeld: 6_628,
  });
});

test("parseNasdaq accepte l'état sans cours lu : prix, source et date nuls", () => {
  const parsed = parseNasdaq({
    ...row,
    price_cents: null,
    previous_close_cents: null,
    source: null,
    fetched_at: null,
    shares_held: 0,
    holders: 0,
    value_held: 0,
  });

  expect(parsed).toMatchObject({ priceCents: null, previousCloseCents: null, source: null, fetchedAt: null, holders: 0 });
});

test("parseNasdaq accepte une clôture précédente absente", () => {
  expect(parseNasdaq({ ...row, previous_close_cents: null })).toMatchObject({ priceCents: 44_190, previousCloseCents: null });
});

test("parseNasdaq refuse ce qui n'a pas la forme attendue", () => {
  expect(parseNasdaq(null)).toBeNull();
  expect(parseNasdaq("QQQ")).toBeNull();
  expect(parseNasdaq({ ...row, symbol: "" })).toBeNull();
  expect(parseNasdaq({ ...row, price_cents: 0 })).toBeNull();
  expect(parseNasdaq({ ...row, price_cents: "44190" })).toBeNull();
  expect(parseNasdaq({ ...row, source: null })).toBeNull();
  expect(parseNasdaq({ ...row, fetched_at: "hier" })).toBeNull();
  expect(parseNasdaq({ ...row, previous_close_cents: -1 })).toBeNull();
  expect(parseNasdaq({ ...row, holders: -1 })).toBeNull();
  expect(parseNasdaq({ ...row, shares_held: Number.NaN })).toBeNull();
  expect(parseNasdaq({ ...row, value_held: undefined })).toBeNull();
});

test("nasdaqChange : variation du jour, nulle sans clôture précédente ou sans cours", () => {
  expect(nasdaqChange({ priceCents: 44_190, previousCloseCents: 43_750 })).toBeCloseTo(1.0057, 3);
  expect(nasdaqChange({ priceCents: 43_000, previousCloseCents: 43_750 })!).toBeLessThan(0);
  expect(nasdaqChange({ priceCents: 44_190, previousCloseCents: null })).toBeNull();
  expect(nasdaqChange({ priceCents: null, previousCloseCents: null })).toBeNull();
});

test("parseNasdaqCandles accepte la forme de la fonction SQL et range les bougies dans l'ordre", () => {
  const parsed = parseNasdaqCandles({
    symbol: "QQQ",
    period: "15m",
    candles: [
      { t: "2026-12-04T15:15:00+00:00", o: 44_800, h: 44_800, l: 44_800, c: 44_800, v: 0 },
      { t: "2026-12-04T15:00:00+00:00", o: 44_190, h: 44_500, l: 44_000, c: 44_000, v: 0 },
    ],
  });

  expect(parsed?.candles.map((candle) => candle.t)).toEqual([Date.parse("2026-12-04T15:00:00Z"), Date.parse("2026-12-04T15:15:00Z")]);
  expect(parsed).toMatchObject({ symbol: "QQQ", period: "15m" });
});

test("parseNasdaqCandles refuse une période inconnue et une bougie incohérente", () => {
  expect(parseNasdaqCandles(null)).toBeNull();
  expect(parseNasdaqCandles({ symbol: "QQQ", period: "5m", candles: [] })).toBeNull();
  expect(parseNasdaqCandles({ symbol: "", period: "1H", candles: [] })).toBeNull();
  expect(
    parseNasdaqCandles({ symbol: "QQQ", period: "1H", candles: [{ t: "2026-12-04T15:00:00Z", o: 1, h: 1, l: 2, c: 1, v: 0 }] }),
  ).toBeNull();
});
