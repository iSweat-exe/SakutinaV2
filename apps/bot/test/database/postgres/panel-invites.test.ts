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
    INSERT INTO invite_join (guild_id, member_id, inviter_id, code, joined_at, left_at) VALUES
      ('g', 'm1', 'boss', 'x', now(), NULL), ('g', 'm2', 'boss', 'x', now(), now()), ('g', 'm3', 'boss', 'y', now(), NULL),
      ('g', 'm4', 'ally', 'z', now(), NULL), ('g', 'm5', NULL, NULL, now(), NULL), ('other', 'm9', 'boss', 'x', now(), NULL);
    INSERT INTO member_profile (guild_id, member_id, first_seen_at, display_name) VALUES ('g', 'boss', now(), 'Le Boss');
  `);
});

afterAll(async () => {
  await client.close();
});

type Invites = {
  totals: { joined: number; present: number; inviters: number; unattributed: number };
  inviters: Array<{ member_id: string; name: string | null; avatar: string | null; joined: number; present: number; left: number }>;
};

test("panel_invites classe les inviteurs par membres encore présents, sans mélanger les serveurs", async () => {
  await actAs(client, ADMIN);
  const { rows } = await client.query<{ result: Invites }>("SELECT panel_invites('g') AS result");

  expect(rows[0]!.result.totals).toEqual({ joined: 4, present: 3, inviters: 2, unattributed: 1 });
  expect(rows[0]!.result.inviters).toEqual([
    { member_id: "boss", name: "Le Boss", avatar: null, joined: 3, present: 2, left: 1 },
    { member_id: "ally", name: null, avatar: null, joined: 1, present: 1, left: 0 },
  ]);
});

test("panel_reset_invites remet un inviteur à zéro, journalise, puis tout le serveur", async () => {
  await actAs(client, ADMIN);
  const one = await client.query<{ result: Invites }>("SELECT panel_reset_invites('g', 'boss') AS result");

  expect(one.rows[0]!.result.inviters.map((row) => row.member_id)).toEqual(["ally"]);
  await expect(client.query("SELECT panel_reset_invites('g', 'bad id!')")).rejects.toThrow(/invalid member/);

  const all = await client.query<{ result: Invites }>("SELECT panel_reset_invites('g') AS result");

  expect(all.rows[0]!.result.totals.joined).toBe(0);
  expect((await client.query("SELECT count(*)::int AS n FROM invite_join WHERE guild_id = 'other'")).rows[0]).toEqual({ n: 1 });
  const audit = await client.query<{ action: string; actor_id: string }>(
    "SELECT action, actor_id FROM audit_event WHERE action = 'invites.reset' ORDER BY occurred_at",
  );

  expect(audit.rows).toEqual([
    { action: "invites.reset", actor_id: "d-admin" },
    { action: "invites.reset", actor_id: "d-admin" },
  ]);
});
