import { expect, test } from "bun:test";

import { defaultQuoteSources, nasdaqComSource, stooqSource, toCents, yahooSource, type FetchLike } from "@/http/stock-sources.ts";

const reply =
  (body: string, status = 200): FetchLike =>
  async () => ({ ok: status >= 200 && status < 300, status, text: async () => body });
const failing: FetchLike = async () => {
  throw new Error("réseau coupé");
};

test("toCents : nombres et textes de prix, jamais une valeur absurde", () => {
  expect(toCents(441.9)).toBe(44_190);
  expect(toCents("$441.90")).toBe(44_190);
  expect(toCents("$1,441.90")).toBe(144_190);
  expect(toCents("N/D")).toBeNull();
  expect(toCents(0)).toBeNull();
  expect(toCents(-3)).toBeNull();
  expect(toCents(null)).toBeNull();
  expect(toCents(Number.NaN)).toBeNull();
});

test("Stooq : le cours est la clôture de la ligne CSV, sans clôture précédente", async () => {
  const csv = "Symbol,Date,Time,Open,High,Low,Close,Volume\r\nQQQ.US,2026-12-03,22:00:09,440.1,443.0,439.5,441.9,31000000\r\n";

  expect(await stooqSource(reply(csv)).fetch("QQQ")).toEqual({ priceCents: 44_190, previousCloseCents: null, source: "stooq" });
});

test("Stooq : « N/D » (symbole inconnu), CSV vide ou statut d'erreur donnent null", async () => {
  const unknown = "Symbol,Date,Time,Open,High,Low,Close,Volume\nQQQ.US,N/D,N/D,N/D,N/D,N/D,N/D,N/D\n";

  expect(await stooqSource(reply(unknown)).fetch("QQQ")).toBeNull();
  expect(await stooqSource(reply("")).fetch("QQQ")).toBeNull();
  expect(await stooqSource(reply("x", 503)).fetch("QQQ")).toBeNull();
  expect(await stooqSource(failing).fetch("QQQ")).toBeNull();
});

test("Yahoo : prix du marché et clôture précédente lus dans meta", async () => {
  const json = JSON.stringify({ chart: { result: [{ meta: { regularMarketPrice: 441.9, chartPreviousClose: 437.5 } }], error: null } });

  expect(await yahooSource(reply(json)).fetch("QQQ")).toEqual({ priceCents: 44_190, previousCloseCents: 43_750, source: "yahoo" });
});

test("Yahoo : format inattendu, résultat vide, JSON cassé ou réseau coupé donnent null", async () => {
  expect(await yahooSource(reply(JSON.stringify({ chart: { result: null, error: { code: "Not Found" } } }))).fetch("QQQ")).toBeNull();
  expect(await yahooSource(reply(JSON.stringify({ chart: { result: [{ meta: {} }] } }))).fetch("QQQ")).toBeNull();
  expect(await yahooSource(reply("<html>")).fetch("QQQ")).toBeNull();
  expect(await yahooSource(reply("{}", 429)).fetch("QQQ")).toBeNull();
  expect(await yahooSource(failing).fetch("QQQ")).toBeNull();
});

test("Nasdaq.com : dernier prix échangé, et la clôture précédente déduite de la variation", async () => {
  const json = JSON.stringify({ data: { primaryData: { lastSalePrice: "$441.90", netChange: "+4.40" } }, status: { rCode: 200 } });
  const down = JSON.stringify({ data: { primaryData: { lastSalePrice: "$441.90", netChange: "-4.40" } } });

  expect(await nasdaqComSource(reply(json)).fetch("QQQ")).toEqual({ priceCents: 44_190, previousCloseCents: 43_750, source: "nasdaq" });
  expect(await nasdaqComSource(reply(down)).fetch("QQQ")).toEqual({ priceCents: 44_190, previousCloseCents: 44_630, source: "nasdaq" });
});

test("Nasdaq.com : sans variation lisible le cours reste valable ; sans prix, null", async () => {
  expect(
    await nasdaqComSource(reply(JSON.stringify({ data: { primaryData: { lastSalePrice: "$441.90", netChange: "N/A" } } }))).fetch("QQQ"),
  ).toEqual({
    priceCents: 44_190,
    previousCloseCents: null,
    source: "nasdaq",
  });
  expect(await nasdaqComSource(reply(JSON.stringify({ data: null, status: { rCode: 400 } }))).fetch("QQQ")).toBeNull();
  expect(await nasdaqComSource(failing).fetch("QQQ")).toBeNull();
});

test("la requête part vers la bonne adresse, avec le symbole encodé et un délai maximal", async () => {
  const seen: { url: string; signal?: AbortSignal }[] = [];
  const spy: FetchLike = async (url, init) => {
    seen.push({ url, signal: init?.signal });

    return { ok: false, status: 500, text: async () => "" };
  };

  await Promise.all(defaultQuoteSources(spy).map((source) => source.fetch("QQQ")));

  expect(seen.map((call) => new URL(call.url).host).sort()).toEqual(["api.nasdaq.com", "query1.finance.yahoo.com", "stooq.com"]);
  expect(seen.every((call) => call.signal instanceof AbortSignal)).toBe(true);
});

test("l'ordre d'essai : Yahoo et Nasdaq.com (variation du jour) avant Stooq", () => {
  expect(defaultQuoteSources().map((source) => source.name)).toEqual(["yahoo", "nasdaq", "stooq"]);
});
