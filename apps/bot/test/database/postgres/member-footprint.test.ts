import { PGlite } from "@electric-sql/pglite";
import { afterAll, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { PostgresActivityStore } from "@/database/postgres/repositories/postgres-activity-store.ts";
import { PostgresEconomyStore } from "@/database/postgres/repositories/postgres-economy-store.ts";
import { PostgresMemberFootprint } from "@/database/postgres/repositories/postgres-member-footprint.ts";
import { countersWith } from "@/domain/activity/counters.ts";
import { EconomyService } from "@/domain/economy/economy-service.ts";

const pglite = new PGlite();
const database = drizzle(pglite) as unknown as Database;
await migrate(database);
afterAll(async () => {
  await pglite.close();
});

test("les serveurs d'un membre viennent de toutes les tables qui le désignent, une seule fois chacun", async () => {
  const activity = new PostgresActivityStore(database);
  const economy = new EconomyService(new PostgresEconomyStore(database));
  const day = (guildId: string, memberId: string) => ({ guildId, memberId, day: "2026-12-20", ...countersWith({ messages: 1 }) });

  await activity.add({ daily: [day("parti", "me"), day("autre", "quelqu'un")], channels: [], hourly: [] });
  await economy.grantStartingBalance("economie", "me", 100);
  await economy.grantStartingBalance("parti", "me", 100);

  const footprint = new PostgresMemberFootprint(database);

  expect([...(await footprint.guildsOf("me"))].sort()).toEqual(["economie", "parti"]);
  expect(await footprint.guildsOf("inconnu")).toEqual([]);
});
