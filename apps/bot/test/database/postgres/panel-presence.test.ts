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
    INSERT INTO presence_status_daily (guild_id, member_id, day, status, seconds) VALUES
      ('g', 'a', current_date, 'online', 3600), ('g', 'b', current_date, 'online', 1800), ('g', 'a', current_date, 'idle', 600),
      ('g', 'a', current_date - 1, 'dnd', 120), ('g', 'a', current_date - 40, 'online', 99999), ('other', 'z', current_date, 'online', 7777);
    INSERT INTO presence_game_daily (guild_id, member_id, day, kind, name, seconds, application_id) VALUES
      ('g', 'a', current_date, 'playing', 'Celeste', 900, '123456789012345678'), ('g', 'b', current_date, 'playing', 'Celeste', 300, NULL),
      ('g', 'a', current_date, 'listening', 'Spotify', 4000, NULL), ('other', 'z', current_date, 'playing', 'Hidden', 5, NULL);
  `);
});

afterAll(async () => {
  await client.close();
});

test("panel_presence additionne le statut et les jeux du serveur sur la période, sans mélanger les serveurs", async () => {
  await actAs(client, ADMIN);
  const { rows } = await client.query<{ result: Record<string, unknown> }>("SELECT panel_presence('g', 7) AS result");
  const result = rows[0]!.result as {
    days: number;
    members: number;
    totals: Record<string, number>;
    daily: Array<Record<string, number | string>>;
    games: Array<{ name: string; kind: string; seconds: number; players: number; application_id: string | null }>;
  };

  expect(result.days).toBe(7);
  expect(result.members).toBe(2);
  expect(result.totals).toEqual({ online: 5400, idle: 600, dnd: 120, offline: 0 });
  expect(result.daily).toHaveLength(7);
  expect(result.daily.at(-1)).toMatchObject({ online: 5400, idle: 600 });
  expect(result.daily.at(-2)).toMatchObject({ dnd: 120 });
  expect(result.games).toEqual([
    { name: "Spotify", kind: "listening", seconds: 4000, players: 1, application_id: null },
    { name: "Celeste", kind: "playing", seconds: 1200, players: 2, application_id: "123456789012345678" },
  ]);
});

test("panel_presence borne la période entre 1 et 30 jours", async () => {
  await actAs(client, ADMIN);
  const { rows } = await client.query<{ result: { days: number; daily: unknown[] } }>("SELECT panel_presence('g', 500) AS result");

  expect(rows[0]!.result.days).toBe(30);
  expect(rows[0]!.result.daily).toHaveLength(30);
});
