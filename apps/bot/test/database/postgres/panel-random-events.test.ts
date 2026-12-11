import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { actAs, installFakeSupabaseAuth } from "../../support/fake-supabase.ts";
import type { Json } from "../../support/json.ts";

// Le refus des non-administrateurs est vérifié pour toute fonction panel_* par panel-functions.test.ts :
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
      ('g', 't1', 'general', 'Texte', 0), ('g', 't2', 'jeux', 'Texte', 1), ('h', 't9', 'autre', NULL, 0);
    INSERT INTO member_xp (guild_id, member_id, xp) VALUES ('g', 'a', 150), ('g', 'b', 0), ('h', 'c', 40);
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

const set = (
  guild: string,
  enabled: boolean | null,
  channel: string | null,
  interval: number | null,
  kinds: string[] | null,
  money: number | null,
  xp: number | null,
) => call("panel_set_random_events", guild, enabled, channel, interval, kinds, money, xp);

test("sans réglage : coupé, valeurs par défaut, salons du serveur et membres qui ont de l'XP", async () => {
  const events = await call("panel_random_events", "g");

  expect(events).toMatchObject({ enabled: false, channel_id: null, interval_minutes: 60, money_reward: 100, xp_reward: 50, xp_members: 1 });
  expect(events.kinds).toEqual([
    "flag",
    "hangman",
    "math",
    "money_drop",
    "quiz",
    "react",
    "riddle",
    "sequence",
    "typing",
    "unscramble",
    "xp_drop",
  ]);
  expect((events.text_channels as Json[]).map((channel) => channel.id)).toEqual(["t1", "t2"]);
});

test("réglage valide : relu tel quel, genres triés sans doublon, journalisé avec son auteur", async () => {
  const events = await set("g", true, "t2", 30, ["xp_drop", "math", "math"], 250, 80);

  expect(events).toMatchObject({
    enabled: true,
    channel_id: "t2",
    interval_minutes: 30,
    kinds: ["math", "xp_drop"],
    money_reward: 250,
    xp_reward: 80,
  });

  const [entry] = (await client.query("SELECT * FROM audit_event WHERE guild_id = 'g' AND action = 'settings.random_events'"))
    .rows as Json[];
  expect(entry).toMatchObject({
    actor_id: "d-admin",
    metadata: {
      enabled: true,
      channel: "t2",
      intervalMinutes: 30,
      kinds: ["math", "xp_drop"],
      moneyReward: 250,
      xpReward: 80,
      source: "panel",
    },
  });

  // L'autre serveur n'est pas touché.
  expect((await call("panel_random_events", "h")).enabled).toBe(false);
});

test("ouvrir exige un salon connu du bot et au moins un genre ; on peut fermer en les gardant", async () => {
  expect(await refused("panel_set_random_events", "g", true, null, 30, ["math"], 100, 50)).toContain("channel required");
  expect(await refused("panel_set_random_events", "g", true, "t9", 30, ["math"], 100, 50)).toContain("invalid channel");
  expect(await refused("panel_set_random_events", "g", true, "t1", 30, [], 100, 50)).toContain("nothing to run");

  const closed = await set("g", false, "t1", 30, [], 100, 50);
  expect(closed).toMatchObject({ enabled: false, channel_id: "t1", kinds: [] });
});

test("bornes : délai 15 à 1 440 minutes, argent 10 à 5 000, XP 10 à 500, genres connus, jamais de valeur omise", async () => {
  const ok = ["g", true, "t1", 60, ["math"], 100, 50] as const;
  const bad = (index: number, value: unknown) => {
    const args: unknown[] = [...ok];
    args[index] = value;

    return refused("panel_set_random_events", ...args);
  };

  expect(await bad(1, null)).toContain("invalid value");
  expect(await bad(4, null)).toContain("invalid value");
  expect(await bad(4, ["math", null])).toContain("invalid value");
  expect(await bad(4, ["loterie"])).toContain("invalid kind");
  expect(await bad(3, 14)).toContain("invalid interval");
  expect(await bad(3, 1441)).toContain("invalid interval");
  expect(await bad(3, null)).toContain("invalid interval");
  expect(await bad(5, 9)).toContain("invalid money reward");
  expect(await bad(5, 5001)).toContain("invalid money reward");
  expect(await bad(6, 9)).toContain("invalid xp reward");
  expect(await bad(6, 501)).toContain("invalid xp reward");

  // Les bornes elles-mêmes passent.
  expect((await set("g", true, "t1", 15, ["math"], 10, 10)).interval_minutes).toBe(15);
  expect((await set("g", true, "t1", 1440, ["math"], 5000, 500)).money_reward).toBe(5000);
});

test("la base refuse aussi, sans passer par la fonction, un genre ou un gain hors limites", async () => {
  await expect(client.exec("INSERT INTO random_event_settings (guild_id, kinds) VALUES ('x', ARRAY['loterie'])")).rejects.toThrow();
  await expect(client.exec("INSERT INTO random_event_settings (guild_id, money_reward) VALUES ('x', 5001)")).rejects.toThrow();
  await expect(client.exec("INSERT INTO member_xp (guild_id, member_id, xp) VALUES ('x', 'y', -1)")).rejects.toThrow();
});
