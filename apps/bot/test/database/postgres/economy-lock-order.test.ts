import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeEach, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { PostgresEconomyStore } from "@/database/postgres/repositories/postgres-economy-store.ts";
import { EconomyService } from "@/domain/economy/economy-service.ts";

// PGlite has a single connection and cannot deadlock: the order of the row locks is checked instead.
const queries: string[] = [];
const pglite = new PGlite();
const database = drizzle(pglite, { logger: { logQuery: (query) => queries.push(query) } }) as unknown as Database;
await migrate(database);
afterAll(async () => {
  await pglite.close();
});

const economy = new EconomyService(new PostgresEconomyStore(database));
let guild = 0;

const locks = () => queries.filter((query) => query.endsWith("for update")).map((query) => /from "(\w+)"/.exec(query)?.[1]);

beforeEach(async () => {
  guild += 1;
  await economy.grantStartingBalance(`g${guild}`, "a", 500);
  await economy.grantStartingBalance(`g${guild}`, "b", 500);
  queries.length = 0;
});

test("une opération sur les caisses verrouille le compte avant la réserve puis le casino", async () => {
  await economy.daily(`g${guild}`, "a", "daily", 10);

  expect(locks()).toEqual(["economy_account", "guild_treasury", "casino_fund"]);
});

test("un virement verrouille les comptes avant les caisses", async () => {
  await economy.pay(`g${guild}`, "a", "b", 100, 5, "pay");

  expect(locks()).toEqual(["economy_account", "guild_treasury", "casino_fund"]);
});

test("un dépôt ou un retrait ne verrouille que le compte : il ne fait attendre personne", async () => {
  await economy.deposit(`g${guild}`, "a", 100, "deposit");
  await economy.withdraw(`g${guild}`, "a", 40, "withdraw");

  expect(locks()).toEqual(["economy_account", "economy_account"]);
  expect(await economy.getAccount(`g${guild}`, "a")).toMatchObject({ wallet: 440, bank: 60 });
});
