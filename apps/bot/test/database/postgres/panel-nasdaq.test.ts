import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { PostgresQuoteStore } from "@/database/postgres/repositories/postgres-quote-store.ts";
import { actAs, installFakeSupabaseAuth } from "../../support/fake-supabase.ts";
import type { Json } from "../../support/json.ts";

// Le refus des non-administrateurs est vérifié pour toute fonction panel_* par panel-functions.test.ts.
const ADMIN = "11111111-1111-1111-1111-111111111111";
let client: PGlite;
let store: PostgresQuoteStore;

beforeAll(async () => {
  client = new PGlite();
  const db = drizzle(client) as unknown as Database;
  store = new PostgresQuoteStore(db);
  await migrate(db);
  await installFakeSupabaseAuth(client);
  await client.exec(`
    INSERT INTO auth.identities VALUES ('${ADMIN}', 'discord', 'd-admin');
    INSERT INTO panel_admin (guild_id, discord_id, role) VALUES ('g', 'd-admin', 'admin'), ('h', 'd-admin', 'admin');
    INSERT INTO economy_account (guild_id, member_id, nasdaq_shares) VALUES ('g', 'a', 10), ('g', 'b', 5), ('g', 'c', 0), ('h', 'a', 40);
  `);
  await actAs(client, ADMIN);
});

afterAll(async () => {
  await client.close();
});

const nasdaq = async (guild: string): Promise<Json> =>
  (await client.query<{ result: Json }>("SELECT panel_nasdaq($1) AS result", [guild])).rows[0]!.result;

test("sans cours lu : prix nul, mais les positions des membres du serveur sont déjà comptées", async () => {
  expect(await nasdaq("g")).toMatchObject({ symbol: "QQQ", price_cents: null, source: null, holders: 2, shares_held: 15, value_held: 0 });
});

test("le magasin de cours : rien au départ, écrit, puis remplacé (une ligne par symbole)", async () => {
  expect(await store.latest("QQQ")).toBeNull();

  const first = {
    symbol: "QQQ",
    priceCents: 44_190,
    previousCloseCents: 43_750,
    source: "yahoo",
    fetchedAt: new Date("2026-12-04T15:00:00Z"),
  };
  await store.save(first);
  expect(await store.latest("QQQ")).toEqual(first);

  const second = { ...first, priceCents: 44_500, previousCloseCents: null, source: "stooq", fetchedAt: new Date("2026-12-04T15:10:00Z") };
  await store.save(second);
  expect(await store.latest("QQQ")).toEqual(second);
  expect((await client.query("SELECT count(*)::int AS n FROM market_quote")).rows[0]).toEqual({ n: 1 });
  expect(await store.latest("AAPL")).toBeNull();
});

test("panel_nasdaq : cours, source, détenteurs et valeur détenue au cours, par serveur", async () => {
  const g = await nasdaq("g");

  expect(g).toMatchObject({ symbol: "QQQ", price_cents: 44_500, previous_close_cents: null, source: "stooq", holders: 2, shares_held: 15 });
  // 15 actions × 445,00 = 6 675.
  expect(g.value_held).toBe(6_675);
  expect(new Date(g.fetched_at as string).toISOString()).toBe("2026-12-04T15:10:00.000Z");

  // L'autre serveur ne voit que ses propres positions.
  expect(await nasdaq("h")).toMatchObject({ holders: 1, shares_held: 40, value_held: 17_800 });
});

test("la base refuse un cours nul ou négatif et une position négative", async () => {
  await expect(
    client.exec("INSERT INTO market_quote (symbol, price_cents, source, fetched_at) VALUES ('X', 0, 's', now())"),
  ).rejects.toThrow();
  await expect(
    client.exec("INSERT INTO market_quote (symbol, price_cents, previous_close_cents, source, fetched_at) VALUES ('X', 5, -1, 's', now())"),
  ).rejects.toThrow();
  await expect(client.exec("UPDATE economy_account SET nasdaq_shares = -1 WHERE guild_id = 'g' AND member_id = 'a'")).rejects.toThrow();
});

const candles = async (guild: string, period: string): Promise<Json> =>
  (await client.query<{ result: Json }>("SELECT panel_nasdaq_candles($1, $2) AS result", [guild, period])).rows[0]!.result;

test("chaque lecture alimente les bougies : ouverture, plus haut, plus bas et clôture du quart d'heure et du jour", async () => {
  // Les deux lectures du test précédent tombent dans la même bougie de 15 minutes et le même jour.
  await store.save({
    symbol: "QQQ",
    priceCents: 44_000,
    previousCloseCents: null,
    source: "yahoo",
    fetchedAt: new Date("2026-12-04T15:12:00Z"),
  });
  await store.save({
    symbol: "QQQ",
    priceCents: 44_800,
    previousCloseCents: null,
    source: "yahoo",
    fetchedAt: new Date("2026-12-04T15:20:00Z"),
  });

  const quarter = await candles("g", "15m");

  expect(quarter).toMatchObject({ symbol: "QQQ", period: "15m" });
  expect(quarter.candles).toEqual([
    { t: "2026-12-04T15:00:00+00:00", o: 44_190, h: 44_500, l: 44_000, c: 44_000, v: 0 },
    { t: "2026-12-04T15:15:00+00:00", o: 44_800, h: 44_800, l: 44_800, c: 44_800, v: 0 },
  ]);
  expect((await candles("g", "1D")).candles).toEqual([
    { t: "2026-12-04T00:00:00+00:00", o: 44_190, h: 44_800, l: 44_000, c: 44_800, v: 0 },
  ]);
  // Une heure regroupe ses quarts d'heure ; les bougies sont communes aux serveurs (donnée de marché).
  expect((await candles("h", "1H")).candles).toEqual([
    { t: "2026-12-04T15:00:00+00:00", o: 44_190, h: 44_800, l: 44_000, c: 44_800, v: 0 },
  ]);
});

test("les bougies de 15 minutes de plus de 30 jours sont purgées, celles du jour restent", async () => {
  await store.save({
    symbol: "QQQ",
    priceCents: 40_000,
    previousCloseCents: null,
    source: "yahoo",
    fetchedAt: new Date("2026-10-01T10:00:00Z"),
  });
  await store.save({
    symbol: "QQQ",
    priceCents: 44_900,
    previousCloseCents: null,
    source: "yahoo",
    fetchedAt: new Date("2026-12-04T15:30:00Z"),
  });

  const counts = (
    await client.query<{ period: string; n: number }>(
      "SELECT period, count(*)::int AS n FROM market_quote_candle GROUP BY period ORDER BY period",
    )
  ).rows;

  expect(counts).toEqual([
    { period: "15m", n: 3 },
    { period: "1d", n: 2 },
  ]);
});

test("une période inconnue est refusée", async () => {
  await expect(candles("g", "5m")).rejects.toThrow(/invalid period/);
});
