import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { actAs, installFakeSupabaseAuth } from "../../support/fake-supabase.ts";

// Le refus des non-développeurs est déjà vérifié pour toute fonction panel_dev_* par panel-functions.test.ts : ici, le contenu.
const DEV = "11111111-1111-1111-1111-111111111111";
const OTHER_DEV = "22222222-2222-2222-2222-222222222222";
let client: PGlite;

type Sample = { discord_id: string; guilds: Record<string, unknown>[] };

const samples = async (user: string): Promise<Sample> => {
  await actAs(client, user);

  return (await client.query<{ value: Sample }>("SELECT panel_dev_embed_samples() AS value")).rows[0]!.value;
};

beforeAll(async () => {
  client = new PGlite();
  await migrate(drizzle(client) as unknown as Database);
  await installFakeSupabaseAuth(client);
  const today = new Date().toISOString().slice(0, 10);

  await client.exec(`
    INSERT INTO auth.identities VALUES ('${DEV}', 'discord', 'd-dev'), ('${OTHER_DEV}', 'discord', 'd-other');
    INSERT INTO bot_developer (discord_id, source) VALUES ('d-dev', 'application'), ('d-other', 'application');
    INSERT INTO bot_guild (guild_id, name, owner_id, member_count) VALUES ('g1', 'Uwu', 'x', 40), ('g2', 'Autre', 'x', 5), ('g3', 'Parti', 'x', 5);
    INSERT INTO guild_settings (guild_id, currency_name) VALUES ('g1', 'coins');
    INSERT INTO member_profile (guild_id, member_id, first_seen_at, joined_at, display_name, username, avatar, last_active_at)
      VALUES ('g1', 'd-dev', now(), '2024-01-03', 'Mika', 'mika', 'hash1', now()),
             ('g2', 'd-dev', now(), NULL, NULL, NULL, NULL, now() - interval '1 day'),
             ('g1', 'd-other', now(), NULL, 'Secret', 'secret', NULL, now());
    INSERT INTO member_profile (guild_id, member_id, first_seen_at, left_at) VALUES ('g3', 'd-dev', now(), now());
    INSERT INTO member_xp (guild_id, member_id, xp) VALUES ('g1', 'd-dev', 150), ('g1', 'd-other', 900);
    INSERT INTO economy_account (guild_id, member_id, wallet, bank)
      VALUES ('g1', 'd-dev', 100, 50), ('g1', 'd-other', 1000, 0), ('g1', 'rich', 5000, 5000);
    INSERT INTO activity_daily (guild_id, member_id, day, messages, voice_seconds)
      VALUES ('g1', 'd-dev', '${today}', 5, 600), ('g1', 'd-dev', '2020-01-01', 99, 99), ('g1', 'd-other', '${today}', 77, 77);
    INSERT INTO member_job (guild_id, member_id, job_id, level, progress) VALUES ('g1', 'd-dev', 'farming', 3, 10);
  `);
});

afterAll(async () => {
  await client.close();
});

test("renvoie le profil de l'appelant sur chaque serveur où il est présent, le plus récent d'abord", async () => {
  const result = await samples(DEV);

  expect(result.discord_id).toBe("d-dev");
  expect(result.guilds.map((guild) => guild.guild_id)).toEqual(["g1", "g2"]);
  expect(result.guilds[0]).toMatchObject({
    name: "Uwu",
    currency: "coins",
    member_count: 40,
    display_name: "Mika",
    username: "mika",
    avatar: "hash1",
    xp: 150,
    messages: 5,
    voice_seconds: 600,
    wallet: 100,
    bank: 50,
    rank: 3,
    jobs: { farming: 3 },
  });
});

test("un serveur sans compte ni activité donne des zéros et pas de solde ni de rang", async () => {
  const [, second] = (await samples(DEV)).guilds;

  expect(second).toMatchObject({
    currency: "pièces",
    xp: 0,
    messages: 0,
    voice_seconds: 0,
    wallet: null,
    bank: null,
    rank: null,
    jobs: {},
  });
});

test("ne mélange jamais les données d'un autre membre", async () => {
  const other = await samples(OTHER_DEV);

  expect(other.discord_id).toBe("d-other");
  expect(other.guilds).toHaveLength(1);
  expect(other.guilds[0]).toMatchObject({ display_name: "Secret", xp: 900, messages: 77, wallet: 1000, rank: 2 });
});

test("le rang est absent au-delà des 100 premiers", async () => {
  await client.exec(`
    INSERT INTO economy_account (guild_id, member_id, wallet, bank)
    SELECT 'g1', 'bot-' || n, 100000 + n, 0 FROM generate_series(1, 120) AS n;
  `);

  expect((await samples(DEV)).guilds[0]).toMatchObject({ rank: null });
});
