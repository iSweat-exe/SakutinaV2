import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { actAs, installFakeSupabaseAuth } from "../../support/fake-supabase.ts";

// Le refus des non-administrateurs est déjà vérifié pour toute fonction panel_* par panel-functions.test.ts :
// ici, les valeurs par défaut, la validation en base, l'audit et l'isolation entre serveurs.
const ADMIN = "11111111-1111-1111-1111-111111111111";
let client: PGlite;

type Json = Record<string, any>;

beforeAll(async () => {
  client = new PGlite();
  await migrate(drizzle(client) as unknown as Database);
  await installFakeSupabaseAuth(client);
  await client.exec(`
    INSERT INTO auth.identities VALUES ('${ADMIN}', 'discord', 'd-admin');
    INSERT INTO panel_admin (guild_id, discord_id, role) VALUES ('g', 'd-admin', 'admin'), ('h', 'd-admin', 'admin');
    INSERT INTO guild_channel (guild_id, channel_id, name, category, position) VALUES
      ('g', 't1', 'general', 'Texte', 0), ('g', 't2', 'logs', 'Texte', 1), ('h', 't9', 'autre', NULL, 0);
    INSERT INTO guild_voice_channel (guild_id, channel_id, name, category, position) VALUES
      ('g', 'v1', 'Lobby', 'Vocal', 0), ('g', 'v2', 'Salon de Zed', 'Vocal', 1), ('h', 'v9', 'Ailleurs', NULL, 0);
  `);
  await actAs(client, ADMIN);
});

afterAll(async () => {
  await client.close();
});

const call = async (name: string, ...args: unknown[]): Promise<Json> => {
  const marks = args.map((_, index) => `$${index + 1}`).join(", ");

  return (await client.query<{ result: Json }>(`SELECT ${name}(${marks}) AS result`, args)).rows[0]!.result;
};

const refused = async (name: string, ...args: unknown[]): Promise<string> => {
  try {
    await call(name, ...args);
  } catch (error) {
    return (error as Error).message;
  }

  return "";
};

const audit = async (action: string, guild = "g"): Promise<Json[]> =>
  (await client.query("SELECT * FROM audit_event WHERE guild_id = $1 AND action = $2 ORDER BY occurred_at", [guild, action])).rows as Json[];

test("sans réglage : tout est coupé, les salons du serveur sont listés", async () => {
  const community = await call("panel_community", "g");

  expect(community.suggestions).toEqual({ enabled: false, channel_id: null, sent_30d: 0 });
  expect(community.voice).toEqual({ enabled: false, hub_channel_id: null, name_template: "{user}", user_limit: 0, active: 0 });
  expect(community.message_log).toEqual({
    enabled: false,
    channel_id: null,
    log_edits: true,
    log_deletes: true,
    log_members: true,
    log_voice: true,
    log_roles: true,
    log_channels: true,
    log_emojis: true,
  });
  expect((community.text_channels as Json[]).map((channel) => channel.id)).toEqual(["t1", "t2"]);
  expect((community.voice_channels as Json[]).map((channel) => channel.id)).toEqual(["v1", "v2"]);
});

test("suggestions : un salon est exigé pour ouvrir, il doit être connu du bot, et le réglage est journalisé", async () => {
  expect(await refused("panel_set_suggestions", "g", true, null)).toContain("channel required");
  expect(await refused("panel_set_suggestions", "g", true, "t9")).toContain("invalid channel");
  expect(await refused("panel_set_suggestions", "g", null, "t1")).toContain("invalid enabled");

  const community = await call("panel_set_suggestions", "g", true, "t1");
  expect(community.suggestions).toMatchObject({ enabled: true, channel_id: "t1" });

  const [entry] = await audit("settings.suggestions");
  expect(entry).toMatchObject({ actor_id: "d-admin", metadata: { enabled: true, channel: "t1", source: "panel" } });

  // L'autre serveur n'est pas touché.
  expect((await call("panel_community", "h")).suggestions.enabled).toBe(false);
});

test("suggestions : le compteur ne compte que les 30 derniers jours et ne révèle aucun auteur", async () => {
  await client.exec(`
    INSERT INTO suggestion (id, guild_id, author_id, channel_id, message_id, created_at) VALUES
      (gen_random_uuid(), 'g', 'a', 't1', 'm1', now()),
      (gen_random_uuid(), 'g', 'b', 't1', 'm2', now() - interval '3 days'),
      (gen_random_uuid(), 'g', 'c', 't1', 'm3', now() - interval '40 days');
  `);

  const community = await call("panel_community", "g");

  expect(community.suggestions.sent_30d).toBe(2);
  expect(JSON.stringify(community)).not.toMatch(/author|"a"|"b"/);
});

test("vocaux temporaires : validation du modèle, de la limite et du salon d'origine", async () => {
  expect(await refused("panel_set_temp_voice", "g", true, null, "{user}", 0)).toContain("channel required");
  expect(await refused("panel_set_temp_voice", "g", true, "t1", "{user}", 0)).toContain("invalid channel");
  expect(await refused("panel_set_temp_voice", "g", true, "v9", "{user}", 0)).toContain("invalid channel");
  expect(await refused("panel_set_temp_voice", "g", true, "v1", "   ", 0)).toContain("invalid name template");
  expect(await refused("panel_set_temp_voice", "g", true, "v1", "x".repeat(51), 0)).toContain("invalid name template");
  expect(await refused("panel_set_temp_voice", "g", true, "v1", "a\nb", 0)).toContain("invalid name template");
  expect(await refused("panel_set_temp_voice", "g", true, "v1", "{user}", 100)).toContain("invalid user limit");
  expect(await refused("panel_set_temp_voice", "g", true, "v1", "{user}", -1)).toContain("invalid user limit");

  const community = await call("panel_set_temp_voice", "g", true, "v1", "  Salon de {user}  ", 5);
  expect(community.voice).toMatchObject({ enabled: true, hub_channel_id: "v1", name_template: "Salon de {user}", user_limit: 5 });

  const [entry] = await audit("settings.temp_voice");
  expect(entry).toMatchObject({ actor_id: "d-admin", metadata: { enabled: true, hub: "v1", userLimit: 5, source: "panel" } });
});

test("vocaux temporaires : un salon créé par le bot ne peut pas devenir le salon d'origine et sort de la liste", async () => {
  await client.exec(`INSERT INTO temp_voice (channel_id, guild_id, owner_id, created_at) VALUES ('v2', 'g', 'zed', now())`);

  expect(await refused("panel_set_temp_voice", "g", true, "v2", "{user}", 0)).toContain("invalid channel");

  const community = await call("panel_community", "g");
  expect((community.voice_channels as Json[]).map((channel) => channel.id)).toEqual(["v1"]);
  expect(community.voice.active).toBe(1);
});

test("journal du serveur : salon exigé, au moins une catégorie, valeurs omises refusées", async () => {
  const set = (enabled: boolean | null, channel: string | null, flags: boolean[]) => ["panel_set_message_log", "g", enabled, channel, ...flags] as const;
  const all = (value: boolean) => [value, value, value, value, value, value, value];

  expect(await refused(...set(true, null, all(true)))).toContain("channel required");
  expect(await refused(...set(true, "v1", all(true)))).toContain("invalid channel");
  expect(await refused(...set(true, "t2", all(false)))).toContain("nothing to log");
  expect(await refused(...set(null, "t2", all(true)))).toContain("invalid value");

  // Une seule catégorie suffit, même si les messages sont coupés.
  expect((await call(...set(true, "t2", [false, false, false, true, false, false, false]))).message_log).toMatchObject({ enabled: true, log_voice: true, log_members: false });

  const community = await call("panel_set_message_log", "g", true, "t2", false, true, true, false, true, false, true);
  expect(community.message_log).toEqual({
    enabled: true,
    channel_id: "t2",
    log_edits: false,
    log_deletes: true,
    log_members: true,
    log_voice: false,
    log_roles: true,
    log_channels: false,
    log_emojis: true,
  });

  // On peut le couper sans salon ni type : rien n'est exigé d'un module fermé.
  expect((await call(...set(false, null, all(true)))).message_log).toMatchObject({ enabled: false, channel_id: null });

  const entries = await audit("settings.message_log");
  expect(entries).toHaveLength(3);
  expect(entries[1]).toMatchObject({
    actor_id: "d-admin",
    metadata: { enabled: true, channel: "t2", edits: false, deletes: true, members: true, voice: false, roles: true, channels: false, emojis: true, source: "panel" },
  });
});

test("journal du serveur : l'ancienne signature à cinq arguments n'existe plus", async () => {
  const { rows } = await client.query<{ n: number }>("SELECT count(*)::int AS n FROM pg_proc WHERE proname = 'panel_set_message_log'");

  expect(rows[0]!.n).toBe(1);
});
