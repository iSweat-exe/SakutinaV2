import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { actAs, installFakeSupabaseAuth } from "../../support/fake-supabase.ts";

// Le refus des non-administrateurs est déjà vérifié pour toute fonction panel_* par
// panel-functions.test.ts : ici, le contenu.
const ADMIN = "11111111-1111-1111-1111-111111111111";
let client: PGlite;

beforeAll(async () => {
  client = new PGlite();
  await migrate(drizzle(client) as unknown as Database);
  await installFakeSupabaseAuth(client);
  await client.exec(`
    INSERT INTO auth.identities VALUES ('${ADMIN}', 'discord', 'd-admin');
    INSERT INTO panel_admin (guild_id, discord_id, role) VALUES ('g', 'd-admin', 'admin');
    INSERT INTO activity_room (guild_id, channel_id, game, phase, members, players, spectators, updated_at) VALUES
      ('g', 'fresh', 'poker', 'open', 4, 3, 1, now()),
      ('g', 'stale', 'dice', 'open', 2, 2, 0, now() - interval '5 minutes'),
      ('other', 'elsewhere', 'dice', 'open', 9, 9, 0, now());
  `);
});

afterAll(async () => {
  await client.close();
});

test("panel_activity_rooms renvoie ses données à un administrateur", async () => {
  await actAs(client, ADMIN);
  const { rows } = await client.query<{ result: Record<string, unknown> }>("SELECT panel_activity_rooms('g') AS result");

  const result = rows[0]?.result as { generated_at: string; rooms: Array<Record<string, unknown>> };

  expect(result.generated_at).toBeString();
  // Only this server's rooms, and none whose snapshot is stale.
  expect(result.rooms.map((room) => room.channel_id)).toEqual(["fresh"]);
  expect(result.rooms[0]).toMatchObject({ game: "poker", phase: "open", members: 4, players: 3, spectators: 1 });
});
