import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { PostgresActivityRoomStore } from "@/database/postgres/repositories/postgres-activity-room-store.ts";
import type { ActivityRoomRow } from "@/domain/casino/activity-room-store.ts";

let client: PGlite;
let store: PostgresActivityRoomStore;

const row = (channelId: string, extra: Partial<ActivityRoomRow> = {}): ActivityRoomRow => ({
  guildId: "g",
  channelId,
  game: null,
  phase: "voting",
  members: 1,
  players: 0,
  spectators: 0,
  openedAt: new Date("2026-01-01T10:00:00Z"),
  ...extra,
});
const read = async () =>
  (
    await client.query<{ channel_id: string; game: string | null; players: number; opened_at: Date }>(
      "SELECT channel_id, game, players, opened_at FROM activity_room ORDER BY channel_id",
    )
  ).rows;

beforeAll(async () => {
  client = new PGlite();
  const db = drizzle(client) as unknown as Database;

  await migrate(db);
  store = new PostgresActivityRoomStore(db);
});

afterAll(async () => {
  await client.close();
});

test("publish remplace l'instantané : met à jour, ajoute et retire les salons fermés", async () => {
  await store.publish([row("a"), row("b")], new Date());
  expect((await read()).map((r) => r.channel_id)).toEqual(["a", "b"]);

  await store.publish([row("a", { game: "poker", players: 3, openedAt: new Date("2026-02-02T00:00:00Z") })], new Date());
  const rows = await read();

  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ channel_id: "a", game: "poker", players: 3 });
  // The first appearance of a room is kept across refreshes.
  expect(rows[0]?.opened_at.toISOString()).toBe("2026-01-01T10:00:00.000Z");

  await store.publish([], new Date());
  expect(await read()).toEqual([]);
});
