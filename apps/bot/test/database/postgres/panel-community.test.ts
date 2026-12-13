import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { actAs, installFakeSupabaseAuth } from "../../support/fake-supabase.ts";
import { obj, type Json } from "../../support/json.ts";

// Le refus des non-administrateurs est déjà vérifié pour toute fonction panel_* par panel-functions.test.ts :
// ici, les valeurs par défaut, la validation en base, l'audit et l'isolation entre serveurs.
const ADMIN = "11111111-1111-1111-1111-111111111111";
let client: PGlite;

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
  (await client.query("SELECT * FROM audit_event WHERE guild_id = $1 AND action = $2 ORDER BY occurred_at", [guild, action]))
    .rows as Json[];

test("sans réglage : tout est coupé, les salons du serveur sont listés", async () => {
  const community = await call("panel_community", "g");

  expect(community.suggestions).toEqual({ enabled: false, channel_id: null, sent_30d: 0 });
  expect(community.voice).toEqual({ enabled: false, hub_channel_id: null, name_template: "{user}", user_limit: 0, active: 0 });
  expect(obj(community.message_log).enabled).toBe(false);
  expect(obj(community.message_log).channel_id).toBeNull();
  expect(obj(community.message_log).events).toHaveLength(18);
  expect(obj(community.message_log).events).toContain("message_edit");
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
  expect(obj((await call("panel_community", "h")).suggestions).enabled).toBe(false);
});

test("suggestions : le compteur ne compte que les 30 derniers jours et ne révèle aucun auteur", async () => {
  await client.exec(`
    INSERT INTO suggestion (id, guild_id, author_id, channel_id, message_id, created_at) VALUES
      (gen_random_uuid(), 'g', 'a', 't1', 'm1', now()),
      (gen_random_uuid(), 'g', 'b', 't1', 'm2', now() - interval '3 days'),
      (gen_random_uuid(), 'g', 'c', 't1', 'm3', now() - interval '40 days');
  `);

  const community = await call("panel_community", "g");

  expect(obj(community.suggestions).sent_30d).toBe(2);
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
  expect(obj(community.voice).active).toBe(1);
});

test("journal du serveur : salon exigé, au moins un événement, valeurs inconnues ou omises refusées", async () => {
  const set = (enabled: boolean | null, channel: string | null, events: string[] | null) =>
    ["panel_set_message_log", "g", enabled, channel, events] as const;
  const all = obj((await call("panel_community", "g")).message_log).events as string[];

  expect(await refused(...set(true, null, all))).toContain("channel required");
  expect(await refused(...set(true, "v1", all))).toContain("invalid channel");
  expect(await refused(...set(true, "t2", []))).toContain("nothing to log");
  expect(await refused(...set(null, "t2", all))).toContain("invalid value");
  expect(await refused(...set(true, "t2", null))).toContain("invalid value");
  expect(await refused(...set(true, "t2", ["voice_join", "ban_everyone"]))).toContain("invalid event");

  // Un seul événement suffit.
  expect((await call(...set(true, "t2", ["voice_move"]))).message_log).toEqual({ enabled: true, channel_id: "t2", events: ["voice_move"] });

  // Les doublons sont écartés, l'ordre est stable.
  const community = await call(...set(true, "t2", ["voice_join", "message_delete", "voice_join"]));
  expect(community.message_log).toEqual({ enabled: true, channel_id: "t2", events: ["message_delete", "voice_join"] });

  // Tout cocher : la liste complète est acceptée telle quelle.
  expect(obj((await call(...set(true, "t2", all))).message_log).events).toHaveLength(18);

  // On peut le couper sans salon ni événement : rien n'est exigé d'un module fermé.
  expect((await call(...set(false, null, []))).message_log).toEqual({ enabled: false, channel_id: null, events: [] });

  const entries = await audit("settings.message_log");
  expect(entries).toHaveLength(4);
  expect(entries[1]).toMatchObject({
    actor_id: "d-admin",
    metadata: { enabled: true, channel: "t2", events: ["message_delete", "voice_join"], source: "panel" },
  });
});

test("journal du serveur : l'ancienne signature n'existe plus, la colonne ne sort que des valeurs connues", async () => {
  const { rows } = await client.query<{ n: number }>("SELECT count(*)::int AS n FROM pg_proc WHERE proname = 'panel_set_message_log'");
  expect(rows[0]!.n).toBe(1);

  let message = "";

  try {
    await client.exec("UPDATE message_log_settings SET log_events = ARRAY['inconnu'] WHERE guild_id = 'g'");
  } catch (error) {
    message = (error as Error).message;
  }

  expect(message).toContain("message_log_events_known");
});

test("compteur infini : éteint par défaut, salon exigé, écrit côté bot, journalisé, isolé par serveur", async () => {
  expect((await call("panel_community", "g")).counting).toEqual({ enabled: false, channel_id: null });
  expect(await refused("panel_set_counting", "g", true, null)).toContain("channel required");
  expect(await refused("panel_set_counting", "g", true, "t9")).toContain("invalid channel");
  expect(await refused("panel_set_counting", "g", null, "t1")).toContain("invalid enabled");

  const on = await call("panel_set_counting", "g", true, "t1");

  expect(on.counting).toEqual({ enabled: true, channel_id: "t1" });
  expect((await client.query("SELECT channel_id FROM counting_settings WHERE guild_id = 'g'")).rows).toEqual([{ channel_id: "t1" }]);
  expect((await call("panel_community", "h")).counting).toEqual({ enabled: false, channel_id: null });

  expect((await call("panel_set_counting", "g", true, "t2")).counting).toEqual({ enabled: true, channel_id: "t2" });
  expect((await call("panel_set_counting", "g", false, null)).counting).toEqual({ enabled: false, channel_id: null });
  expect(await audit("settings.counting")).toHaveLength(3);
});
