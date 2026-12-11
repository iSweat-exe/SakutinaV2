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
