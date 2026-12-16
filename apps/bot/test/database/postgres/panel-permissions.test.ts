import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { actAs, installFakeSupabaseAuth, isForbidden } from "../../support/fake-supabase.ts";
import type { Json } from "../../support/json.ts";

const SUPREME = "11111111-1111-1111-1111-111111111111";
const ADMIN = "22222222-2222-2222-2222-222222222222";
const OWNER = "33333333-3333-3333-3333-333333333333";
const SUPREME_ID = "1138590489176707093";
let client: PGlite;

const call = async (user: string | null, query: string, params: unknown[] = []): Promise<Json> => {
  await actAs(client, user);

  return (await client.query<{ result: Json }>(`SELECT ${query} AS result`, params)).rows[0]!.result;
};

beforeAll(async () => {
  client = new PGlite();
  await migrate(drizzle(client) as unknown as Database);
  await installFakeSupabaseAuth(client);
  await client.exec(`
    INSERT INTO auth.identities VALUES
      ('${SUPREME}', 'discord', '${SUPREME_ID}'), ('${ADMIN}', 'discord', '90000000000000002'), ('${OWNER}', 'discord', '90000000000000003');
    INSERT INTO bot_guild (guild_id, name, owner_id, member_count, human_count, joined_at)
      VALUES ('g', 'Serveur', '90000000000000003', 10, 9, now()), ('h', 'Autre', '90000000000000003', 5, 5, now());
    INSERT INTO panel_admin (guild_id, discord_id, role) VALUES
      ('g', '${SUPREME_ID}', 'admin'), ('g', '90000000000000002', 'admin'), ('h', '${SUPREME_ID}', 'admin'), ('h', '90000000000000002', 'admin');
    INSERT INTO guild_manager (guild_id, member_id) VALUES ('g', '90000000000000004');
    INSERT INTO member_profile (guild_id, member_id, display_name, first_seen_at) VALUES ('g', '90000000000000002', 'Aiko', now());
    CREATE FUNCTION panel_zz_unmapped(p_guild_id text) RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    BEGIN PERFORM panel_assert_admin(p_guild_id); RETURN 'ok'; END; $$;
  `);
});

afterAll(async () => {
  await client.close();
});

const set = (permissions: string[] | null, guild = "g", target = "90000000000000002") =>
  call(SUPREME, "panel_supreme_set_permissions($1, $2, $3)", [guild, target, permissions]);

test("sans ligne de permissions, un administrateur garde l'accès complet d'avant", async () => {
  await actAs(client, ADMIN);
  expect(await isForbidden(client, "SELECT panel_economy('g')")).toBe(false);
  expect(await isForbidden(client, "SELECT panel_moderation('g')")).toBe(false);
  expect(await isForbidden(client, "SELECT panel_set_economy_rules('g', p_currency_name => 'pièces')")).toBe(false);
  expect(await call(ADMIN, "panel_permissions('g')")).toMatchObject({ supreme: false, restricted: false });
  expect(await isForbidden(client, "SELECT panel_zz_unmapped('g')")).toBe(false);
});

test("une restriction ouvre la lecture ou la modification zone par zone, dans la base", async () => {
  await set(["community", "economy"]);
  await actAs(client, ADMIN);

  // Lecture seule de l'économie : voir oui, modifier non.
  expect(await isForbidden(client, "SELECT panel_economy('g')")).toBe(false);
  expect(await isForbidden(client, "SELECT panel_set_economy_rules('g', p_currency_name => 'x')")).toBe(true);
  // Une zone non listée est fermée en lecture comme en écriture ; le tableau de bord reste ouvert.
  expect(await isForbidden(client, "SELECT panel_moderation('g')")).toBe(true);
  expect(await isForbidden(client, "SELECT panel_set_antiraid('g')")).toBe(true);
  expect(await isForbidden(client, "SELECT panel_overview('g')")).toBe(false);
  expect(await isForbidden(client, "SELECT panel_social('g')")).toBe(false);

  expect(await call(ADMIN, "panel_permissions('g')")).toEqual({
    supreme: false,
    restricted: true,
    levels: { moderation: "none", economy: "view", shop: "none", community: "view", progression: "none", settings: "none" },
  });
});

test("`zone.manage` inclut la lecture et ouvre les écritures de la zone", async () => {
  const result = await set(["shop.manage"]);

  expect((result.admins as Array<Record<string, Json>>).find((admin) => admin.discord_id === "90000000000000002")?.permissions).toEqual([
    "shop",
    "shop.manage",
  ]);

  await actAs(client, ADMIN);
  expect(await isForbidden(client, "SELECT panel_shop('g')")).toBe(false);
  expect(await isForbidden(client, "SELECT panel_set_shop_settings('g', p_enabled => true)")).toBe(false);
  expect(await isForbidden(client, "SELECT panel_economy('g')")).toBe(true);
});

test("la restriction est propre au serveur, et une fonction inconnue de la table est refusée à un restreint", async () => {
  await actAs(client, ADMIN);
  expect(await isForbidden(client, "SELECT panel_economy('h')")).toBe(false);
  expect(await isForbidden(client, "SELECT panel_zz_unmapped('h')")).toBe(false);
  expect(await isForbidden(client, "SELECT panel_zz_unmapped('g')")).toBe(true);
});

test("le suprême n'est jamais restreint, même s'il administre le serveur", async () => {
  await actAs(client, SUPREME);
  expect(await isForbidden(client, "SELECT panel_set_economy_rules('g', p_currency_name => 'pièces')")).toBe(false);
  expect(await call(SUPREME, "panel_permissions('g')")).toMatchObject({ supreme: true, restricted: false });
  expect(await isForbidden(client, `SELECT panel_supreme_set_permissions('g', '${SUPREME_ID}', '{}')`)).toBe(false);
});

test("le propriétaire du serveur et un gestionnaire synchronisé se restreignent aussi", async () => {
  await set([], "g", "90000000000000003");
  await actAs(client, OWNER);
  expect(await isForbidden(client, "SELECT panel_economy('g')")).toBe(true);
  expect(await isForbidden(client, "SELECT panel_overview('g')")).toBe(false);
  expect(await isForbidden(client, "SELECT panel_economy('h')")).toBe(false);

  await set(["settings"], "g", "90000000000000004");
});

test("la liste montre chaque administrateur du serveur, son rôle et ses permissions", async () => {
  const list = await call(SUPREME, "panel_supreme_permissions('g')");
  const admins = list.admins as Array<Record<string, Json>>;

  expect(list.areas).toEqual(["community", "economy", "moderation", "progression", "settings", "shop"]);
  expect((list.guilds as unknown[]).length).toBe(2);
  expect(admins.map((admin) => [admin.discord_id, admin.role, admin.permissions])).toEqual([
    ["90000000000000003", "owner", []],
    ["90000000000000002", "admin", ["shop", "shop.manage"]],
    [SUPREME_ID, "admin", null],
    ["90000000000000004", "admin", ["settings"]],
  ]);
  expect(admins.find((admin) => admin.discord_id === "90000000000000002")?.name).toBe("Aiko");
  expect(admins.find((admin) => admin.discord_id === SUPREME_ID)?.supreme).toBe(true);
  // Sans serveur choisi : seulement la liste des serveurs.
  expect((await call(SUPREME, "panel_supreme_permissions()")).admins).toEqual([]);
});

test("remettre NULL rend l'accès complet, et chaque changement est journalisé avec son auteur", async () => {
  await set(null);
  await actAs(client, ADMIN);
  expect(await isForbidden(client, "SELECT panel_moderation('g')")).toBe(false);
  expect(
    (await client.query("SELECT 1 FROM panel_admin_permission WHERE guild_id = 'g' AND discord_id = '90000000000000002'")).rows,
  ).toEqual([]);

  const audit = (
    await client.query<{ actor_id: string; target_id: string; metadata: Json }>(
      "SELECT actor_id, target_id, metadata FROM audit_event WHERE action = 'panel.permissions' AND target_id = '90000000000000002' ORDER BY occurred_at DESC, id LIMIT 1",
    )
  ).rows[0];

  expect(audit).toMatchObject({ actor_id: SUPREME_ID, target_id: "90000000000000002", metadata: { permissions: null, source: "panel" } });
});

test("seul le suprême écrit : un administrateur, même propriétaire, est refusé, et les valeurs invalides aussi", async () => {
  for (const user of [ADMIN, OWNER, null]) {
    await actAs(client, user);
    expect(await isForbidden(client, "SELECT panel_supreme_set_permissions('g', '90000000000000002', '{economy}')")).toBe(true);
    expect(await isForbidden(client, "SELECT panel_supreme_permissions('g')")).toBe(true);
  }

  await actAs(client, SUPREME);
  await expect(client.query("SELECT panel_supreme_set_permissions('g', '90000000000000002', '{casino}')")).rejects.toThrow(
    /unknown permission/,
  );
  await expect(client.query("SELECT panel_supreme_set_permissions('g', '90000000000000002', '{economy.write}')")).rejects.toThrow(
    /unknown permission/,
  );
  await expect(client.query("SELECT panel_supreme_set_permissions('g', '90000000000000999', '{economy}')")).rejects.toThrow(
    /not an administrator/,
  );
  await expect(client.query(`SELECT panel_supreme_set_permissions('g', '${SUPREME_ID}', '{economy}')`)).rejects.toThrow(
    /invalid administrator/,
  );
  await expect(client.query("SELECT panel_supreme_set_permissions('g', 'pas-un-id', '{economy}')")).rejects.toThrow(
    /invalid administrator/,
  );
});
