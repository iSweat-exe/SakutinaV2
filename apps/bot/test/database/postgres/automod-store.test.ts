import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { PostgresAutomodStore } from "@/database/postgres/repositories/postgres-automod-store.ts";

let client: PGlite;
let store: PostgresAutomodStore;

beforeAll(async () => {
  client = new PGlite();
  const db = drizzle(client) as unknown as Database;
  store = new PostgresAutomodStore(db);
  await migrate(db);
});

afterAll(async () => {
  await client.close();
});

const now = new Date("2026-12-22T12:00:00Z");
const offence = {
  guildId: "g",
  memberId: "m",
  rule: "spam",
  filterId: null,
  channelId: "c",
  outcome: "warned",
  minutes: null,
  ladder: true,
  createdAt: now,
} as const;

test("infractions : seules celles de l'échelle, du membre et de la fenêtre comptent ; effacement et purge", async () => {
  await store.addOffence(offence);
  await store.addOffence({ ...offence, ladder: false });
  await store.addOffence({ ...offence, memberId: "autre" });
  await store.addOffence({ ...offence, createdAt: new Date("2026-10-01T00:00:00Z") });

  expect(await store.countLadderOffences("g", "m", new Date("2026-12-15T00:00:00Z"))).toBe(1);
  expect(await store.countLadderOffences("h", "m", new Date("2026-12-15T00:00:00Z"))).toBe(0);
  expect(await store.purgeBefore(new Date("2026-11-22T00:00:00Z"))).toBe(1);
  await store.forgetMember("g", "m");
  expect((await client.query("SELECT member_id FROM automod_offence")).rows).toEqual([{ member_id: "autre" }]);
});

test("messages examinés : les lots d'un même jour s'additionnent", async () => {
  await store.addChecked([{ guildId: "g", day: "2026-12-22", count: 3 }]);
  await store.addChecked([{ guildId: "g", day: "2026-12-22", count: 4 }]);
  await store.addChecked([]);

  expect((await client.query("SELECT checked FROM automod_daily")).rows).toEqual([{ checked: 7 }]);
});
