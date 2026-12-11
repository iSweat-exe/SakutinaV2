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
    -- Maintenant, il y a 3 jours (période courante de 7 j), il y a 10 jours (période précédente) ; un autre serveur ne compte pas.
    INSERT INTO activity_hourly (guild_id, day, hour, messages, voice_seconds) VALUES
      ('g', (now() AT TIME ZONE 'utc')::date, 0, 5, 120),
      ('g', ((now() AT TIME ZONE 'utc') - interval '3 days')::date, 12, 7, 0),
      ('g', ((now() AT TIME ZONE 'utc') - interval '10 days')::date, 12, 4, 60),
      ('autre', (now() AT TIME ZONE 'utc')::date, 0, 999, 999);
  `);
});

afterAll(async () => {
  await client.close();
});

type Trend = {
  days: number;
  buckets: { messages: number; voice_minutes: number }[];
  previous: { messages: number; voice_minutes: number };
};

async function trend(days: number): Promise<Trend> {
  await actAs(client, ADMIN);
  const { rows } = await client.query<{ result: Trend }>(`SELECT panel_activity_trend('g', ${days}) AS result`);

  return rows[0]!.result;
}

test("7 jours : un point par jour, la période précédente est comparée, l'autre serveur est ignoré", async () => {
  const result = await trend(7);

  expect(result.days).toBe(7);
  expect(result.buckets).toHaveLength(7);
  expect(result.buckets.reduce((sum, b) => sum + b.messages, 0)).toBe(12);
  expect(result.previous).toEqual({ messages: 4, voice_minutes: 1 });
});

test("24 h : un point par heure", async () => {
  expect((await trend(1)).buckets).toHaveLength(24);
});

test("30 jours : 30 points ; une période inconnue est refusée", async () => {
  expect((await trend(30)).buckets).toHaveLength(30);
  await actAs(client, ADMIN);
  await expect(client.query("SELECT panel_activity_trend('g', 5)")).rejects.toThrow();
});
