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
    INSERT INTO member_profile (guild_id, member_id, first_seen_at, joined_at, left_at, last_active_at, display_name) VALUES
      ('g', 'low', now(), now(), NULL, now(), 'Low'),
      ('g', 'high', now(), now(), NULL, now(), 'High'),
      ('g', 'gone', now(), now(), now(), now(), 'Gone'),
      ('h', 'other', now(), now(), NULL, now(), 'Other');
    INSERT INTO phaethon_trust (guild_id, member_id, score, profile, factors, computed_at) VALUES
      ('g', 'low', 10, 'chameleon', '[{"id":"identity-unstable","points":-20}]', now()),
      ('g', 'high', 90, 'regular', '[]', now()),
      ('g', 'gone', 5, 'ghost', '[]', now()),
      ('h', 'other', 1, 'lurker', '[]', now());
  `);
});

afterAll(async () => {
  await client.close();
});

test("panel_phaethon_trust liste les membres présents sous le seuil, de ce serveur seulement", async () => {
  await actAs(client, ADMIN);
  const { rows } = await client.query<{
    result: { total: number; below: number; members: { member_id: string; name: string; score: number }[] };
  }>("SELECT panel_phaethon_trust('g') AS result");
  const { result } = rows[0]!;

  expect(result.below).toBe(25);
  expect(result.total).toBe(1);
  expect(result.members.map((member) => member.member_id)).toEqual(["low"]);
  expect(result.members[0]).toMatchObject({ name: "Low", score: 10 });
});

test("un seuil plus haut élargit la liste, sans jamais montrer un membre parti", async () => {
  await actAs(client, ADMIN);
  const { rows } = await client.query<{ result: { members: { member_id: string }[] } }>("SELECT panel_phaethon_trust('g', 95) AS result");

  expect(rows[0]?.result.members.map((member) => member.member_id)).toEqual(["low", "high"]);
});

test("panel_phaethon_member_history rend l'historique et les miniatures du membre demandé seulement", async () => {
  await client.exec(`
    INSERT INTO identity_event (id, guild_id, member_id, kind, old_value, new_value, occurred_at) VALUES
      (gen_random_uuid(), 'g', 'low', 'nickname', 'A', 'B', now() - interval '2 days'),
      (gen_random_uuid(), 'g', 'low', 'roles', NULL, '+1', now()),
      (gen_random_uuid(), 'g', 'high', 'nickname', 'X', 'Y', now());
    INSERT INTO phaethon_avatar (guild_id, member_id, hash, image, captured_at) VALUES
      ('g', 'low', 'h1', '\\x010203', now()), ('g', 'high', 'h2', '\\x01', now());
  `);
  await actAs(client, ADMIN);
  const { rows } = await client.query<{ result: { identity: { kind: string }[]; avatars: { hash: string; image: string }[] } }>(
    "SELECT panel_phaethon_member_history('g', 'low') AS result",
  );

  expect(rows[0]?.result.identity.map((event) => event.kind)).toEqual(["nickname"]);
  expect(rows[0]?.result.avatars).toEqual([expect.objectContaining({ hash: "h1", image: "AQID" })]);
});
