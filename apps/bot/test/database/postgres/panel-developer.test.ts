import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { PostgresDeveloperStore } from "@/database/postgres/repositories/postgres-developer-store.ts";
import { actAs, installFakeSupabaseAuth } from "../../support/fake-supabase.ts";

// Les refus de panel_dev_* sont vérifiés pour toute fonction par panel-functions.test.ts : ici, le contenu, la
// synchronisation par le bot et le retrait d'accès.
const DEV = "11111111-1111-1111-1111-111111111111";
const ADMIN = "22222222-2222-2222-2222-222222222222";
let client: PGlite;
let store: PostgresDeveloperStore;

beforeAll(async () => {
  client = new PGlite();
  const db = drizzle(client) as unknown as Database;

  await migrate(db);
  await installFakeSupabaseAuth(client);
  store = new PostgresDeveloperStore(db);
  await client.exec(`
    INSERT INTO auth.identities VALUES ('${DEV}', 'discord', 'd-dev'), ('${ADMIN}', 'discord', 'd-admin');
    INSERT INTO panel_admin (guild_id, discord_id, role) VALUES ('g', 'd-admin', 'owner');
    INSERT INTO bot_guild (guild_id, name, owner_id, member_count, human_count, joined_at) VALUES
      ('g1', 'Ancien', 'x', 100, 90, '2026-01-01'), ('g2', 'Récent', 'x', 50, 40, now() - interval '2 days');
    -- Une personne sur deux serveurs ne compte qu'une fois ; celle qui a quitté ne compte plus.
    INSERT INTO member_profile (guild_id, member_id, first_seen_at, left_at) VALUES
      ('g1', 'u1', now(), NULL), ('g2', 'u1', now(), NULL), ('g1', 'u2', now(), NULL), ('g1', 'u3', now(), now());
  `);
});

afterAll(async () => {
  await client.close();
});

const isDeveloper = async (user: string) => {
  await actAs(client, user);

  return (await client.query<{ panel_is_developer: boolean }>("SELECT panel_is_developer()")).rows[0]!.panel_is_developer;
};

test("le bot écrit la liste des développeurs : seuls ceux-là sont reconnus, pas l'administrateur d'un serveur", async () => {
  await store.replace([{ discordId: "d-dev", source: "application" }], new Date("2026-12-12T10:00:00Z"));

  expect(await isDeveloper(DEV)).toBe(true);
  expect(await isDeveloper(ADMIN)).toBe(false);
});

test("la vue d'ensemble agrège tous les serveurs, du plus récent au plus ancien", async () => {
  await actAs(client, DEV);

  const overview = (await client.query<{ panel_dev_overview: Record<string, unknown> }>("SELECT panel_dev_overview()")).rows[0]!
    .panel_dev_overview;

  expect(overview).toMatchObject({ guilds: 2, guilds_joined_7d: 1, members: 150, humans: 130, unique_users: 2, developers: 1 });
  expect((overview.recent_guilds as Array<{ id: string }>).map((guild) => guild.id)).toEqual(["g2", "g1"]);
});

test("un développeur retiré de la liste perd l'accès à la synchronisation suivante", async () => {
  await store.replace([{ discordId: "d-other", source: "env" }], new Date());

  expect(await isDeveloper(DEV)).toBe(false);
  await actAs(client, DEV);
  await expect(client.query("SELECT panel_dev_overview()")).rejects.toThrow("forbidden");
});

test("une liste vide retire tout le monde", async () => {
  await store.replace([], new Date());

  expect(await isDeveloper(DEV)).toBe(false);
});
