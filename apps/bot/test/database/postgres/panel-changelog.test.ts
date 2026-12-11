import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { PostgresChangelogStore } from "@/database/postgres/repositories/postgres-changelog-store.ts";
import { CHANGELOG } from "@/domain/changelog/entries.ts";
import { actAs, installFakeSupabaseAuth } from "../../support/fake-supabase.ts";
import { list, type Json } from "../../support/json.ts";

// Le refus des non-administrateurs et des non-membres est vérifié pour toute fonction panel_* par panel-functions.test.ts.
const ADMIN = "11111111-1111-1111-1111-111111111111";
const MEMBER = "22222222-2222-2222-2222-222222222222";
let client: PGlite;
let store: PostgresChangelogStore;

beforeAll(async () => {
  client = new PGlite();
  const db = drizzle(client) as unknown as Database;
  store = new PostgresChangelogStore(db);
  await migrate(db);
  await installFakeSupabaseAuth(client);
  await client.exec(`
    INSERT INTO auth.identities VALUES ('${ADMIN}', 'discord', 'd-admin'), ('${MEMBER}', 'discord', 'd-member');
    INSERT INTO panel_admin (guild_id, discord_id, role) VALUES ('g', 'd-admin', 'admin');
    INSERT INTO member_profile (guild_id, member_id, display_name, first_seen_at) VALUES ('g', 'd-member', 'Membre', now());
    INSERT INTO guild_channel (guild_id, channel_id, name, category, position) VALUES ('g', 'c1', 'nouveautes', 'Général', 0);
  `);
});

afterAll(async () => {
  await client.close();
});

const call = async (name: string, ...args: unknown[]): Promise<Json> => {
  const marks = args.map((_, index) => `$${index + 1}`).join(", ");

  return (await client.query<{ result: Json }>(`SELECT ${name}(${marks}) AS result`, args)).rows[0]!.result;
};

const settings = (value: Json) => call("panel_set_changelog", "g", JSON.stringify(value));

test("les entrées du dépôt sont recopiées en base, une seule fois chacune, et les retirées disparaissent", async () => {
  await store.syncEntries(CHANGELOG);
  await store.syncEntries(CHANGELOG);
  await actAs(client, ADMIN);
  const page = await call("panel_changelog", "g");

  expect(page).toMatchObject({
    enabled: false,
    channel_id: null,
    page: 1,
    pages: Math.ceil(CHANGELOG.length / 5),
    total: CHANGELOG.length,
  });
  expect(list(page.items).map((item: Json) => item.version)).toEqual(CHANGELOG.slice(0, 5).map((item) => item.version));
  expect(list(page.items)[0]).toMatchObject({ title: CHANGELOG[0]!.title, posted_at: null });

  await store.syncEntries(CHANGELOG.slice(0, 2));
  expect((await call("panel_changelog", "g")).total).toBe(2);
  await store.syncEntries(CHANGELOG);
});

test("les anciennes versions se paginent par 5, la plus récente d'abord", async () => {
  const many = Array.from({ length: 12 }, (_, index) => ({
    version: `1.${11 - index}.0`,
    date: "2026-01-01",
    title: `v${index}`,
    items: ["x"],
  }));

  await store.syncEntries(many);
  const second = await call("panel_changelog", "g", 2);

  expect(second).toMatchObject({ page: 2, pages: 3, total: 12 });
  expect(list(second.items).map((item: Json) => item.version)).toEqual(["1.6.0", "1.5.0", "1.4.0", "1.3.0", "1.2.0"]);
  expect((await call("panel_changelog", "g", 99)).page).toBe(3);
  expect((await call("panel_changelog", "g", -4)).page).toBe(1);
  await store.syncEntries(CHANGELOG);
});

test("l'annonce s'ouvre avec un salon connu seulement, et chaque changement est journalisé", async () => {
  await actAs(client, ADMIN);

  await expect(settings({ enabled: true })).rejects.toThrow("invalid channel");
  await expect(settings({ enabled: true, channel_id: "inconnu" })).rejects.toThrow("invalid channel");
  await expect(settings({ enabled: "oui" })).rejects.toThrow("invalid value");
  expect(await settings({ enabled: true, channel_id: "c1" })).toMatchObject({ enabled: true, channel_id: "c1" });
  expect(await store.enabledGuilds()).toEqual([{ guildId: "g", channelId: "c1" }]);
  expect(await settings({ enabled: false })).toMatchObject({ enabled: false, channel_id: "c1" });
  expect(await store.enabledGuilds()).toEqual([]);

  const audit = await client.query("SELECT 1 FROM audit_event WHERE action = 'settings.changelog' AND guild_id = 'g'");

  expect(audit.rows).toHaveLength(2);
});

test("la réservation d'une version est atomique et rendable ; la date d'annonce apparaît dans le panneau", async () => {
  expect(await store.claim("g", CHANGELOG[0]!.version, new Date())).toBe(true);
  expect(await store.claim("g", CHANGELOG[0]!.version, new Date())).toBe(false);
  expect(await store.posted("g")).toEqual(new Set([CHANGELOG[0]!.version]));

  await actAs(client, ADMIN);
  expect(
    list((await call("panel_changelog", "g")).items).find((item: Json) => item.version === CHANGELOG[0]!.version)?.posted_at,
  ).not.toBeNull();

  await store.release("g", CHANGELOG[0]!.version);
  expect(await store.posted("g")).toEqual(new Set());
  expect(await store.claim("g", CHANGELOG[0]!.version, new Date())).toBe(true);
});

test("un membre lit les nouveautés sans voir les réglages", async () => {
  await actAs(client, MEMBER);
  const page = await call("panel_my_changelog", "g");

  expect(page).toMatchObject({ page: 1, total: CHANGELOG.length });
  expect(page.enabled).toBeUndefined();
  expect(list(page.items)[0]).toMatchObject({ version: CHANGELOG[0]!.version });
});
