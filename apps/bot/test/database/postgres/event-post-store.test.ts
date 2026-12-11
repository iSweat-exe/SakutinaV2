import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import { MemoryEventPostStore } from "@/database/in-memory/memory-event-post-store.ts";
import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { PostgresEventPostStore } from "@/database/postgres/repositories/postgres-event-post-store.ts";
import { buildEvent, EventBoard } from "@/domain/community/event-board.ts";
import type { EventPostStore } from "@/domain/community/event-post-store.ts";

let client: PGlite;
let postgres: PostgresEventPostStore;

beforeAll(async () => {
  client = new PGlite();
  const db = drizzle(client) as unknown as Database;
  postgres = new PostgresEventPostStore(db);
  await migrate(db);
});

afterAll(async () => {
  await client.close();
});

const stores: ReadonlyArray<readonly [string, () => EventPostStore]> = [
  ["mémoire", () => new MemoryEventPostStore()],
  ["PostgreSQL", () => postgres],
];

for (const [name, make] of stores) {
  test(`${name} : un message par serveur, remplacé puis oublié`, async () => {
    const store = make();

    await store.save({ guildId: "g1", channelId: "c", messageId: "m1" });
    await store.save({ guildId: "g1", channelId: "c", messageId: "m2" });
    await store.save({ guildId: "g2", channelId: "c", messageId: "m3" });

    const all = [...(await store.all())]
      .filter((post) => post.guildId === "g1" || post.guildId === "g2")
      .sort((a, b) => a.guildId.localeCompare(b.guildId));

    expect(all.map((post) => post.messageId)).toEqual(["m2", "m3"]);

    await store.remove("g1");
    await store.remove("g2");

    expect((await store.all()).filter((post) => post.guildId === "g1" || post.guildId === "g2")).toEqual([]);
  });
}

test("le tableau retient le message d'un événement ouvert et l'oublie quand il est gagné ou expiré", async () => {
  const store = new MemoryEventPostStore();
  let clock = 1_000;
  const board = new EventBoard(
    () => 0,
    () => clock,
    store,
  );
  const settings = { intervalMinutes: 60 };
  const first = buildEvent("math", "g", "c", clock, () => 0, { money: 1, xp: 1 });

  board.open({ ...first, messageId: "m1" }, settings);
  await Promise.resolve();

  expect(await store.all()).toEqual([{ guildId: "g", channelId: "c", messageId: "m1" }]);

  expect(board.close("g", first.id)).toBe(true);
  await Promise.resolve();

  expect(await store.all()).toEqual([]);

  const second = buildEvent("math", "g", "c", clock, () => 0, { money: 1, xp: 1 });

  board.open({ ...second, messageId: "m2" }, settings);
  clock += 10 * 60_000;
  board.expire(clock);
  await Promise.resolve();

  expect(await store.all()).toEqual([]);
});

test("une panne du stockage ne bloque jamais l'événement : l'erreur est signalée, rien n'est levé", async () => {
  const failing: EventPostStore = {
    save: async () => Promise.reject(new Error("boom")),
    remove: async () => Promise.reject(new Error("boom")),
    all: async () => [],
  };
  const errors: unknown[] = [];
  const board = new EventBoard(
    () => 0,
    () => 1_000,
    failing,
    (error) => errors.push(error),
  );
  const event = buildEvent("math", "g", "c", 1_000, () => 0, { money: 1, xp: 1 });

  board.open({ ...event, messageId: "m" }, { intervalMinutes: 60 });

  expect(board.close("g", event.id)).toBe(true);

  await new Promise((resolve) => setTimeout(resolve, 0));

  expect(errors).toHaveLength(2);
});
