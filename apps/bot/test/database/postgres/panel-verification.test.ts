import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { actAs, installFakeSupabaseAuth } from "../../support/fake-supabase.ts";

// Le refus des non-administrateurs est déjà vérifié pour toute fonction panel_* par
// panel-functions.test.ts : ici, le contenu.
const ADMIN = "11111111-1111-1111-1111-111111111111";
const GATE = "aaaaaaaa-0000-4000-8000-000000000001";
const OTHER_GATE = "aaaaaaaa-0000-4000-8000-000000000002";
let client: PGlite;

type Result = {
  totals: { total: number; last_30_days: number; flagged: number; role_failed: number };
  gates: { id: string; enabled: boolean; verified: number }[];
  recent: Record<string, unknown>[];
};

const read = async () => (await client.query<{ result: Result }>("SELECT panel_verification('g') AS result")).rows[0]!.result;

beforeAll(async () => {
  client = new PGlite();
  await migrate(drizzle(client) as unknown as Database);
  await installFakeSupabaseAuth(client);
  await client.exec(`
    INSERT INTO auth.identities VALUES ('${ADMIN}', 'discord', 'd-admin');
    INSERT INTO panel_admin (guild_id, discord_id, role) VALUES ('g', 'd-admin', 'admin');
    INSERT INTO verification_gate (id, guild_id, channel_id, role_id, title, button_label, created_by)
      VALUES ('${GATE}', 'g', 'c1', 'r1', 'Vérification', 'Vérifier', 'd-admin'),
             ('${OTHER_GATE}', 'h', 'c9', 'r9', 'Autre', 'Vérifier', 'x');
    INSERT INTO verification_record (guild_id, gate_id, user_id, ip_hash, fingerprint_hash, user_agent, country, risk_score, risk_reasons, role_given)
      VALUES ('g', '${GATE}', 'u1', 'hash-secret-ip', 'hash-secret-fp', 'UA-secret', 'FR', 0, '[]', true),
             ('g', '${GATE}', 'u2', 'hash-secret-ip', 'hash-secret-fp', 'UA-secret', 'DE', 60, '[{"code":"raid","count":2}]', false),
             ('h', '${OTHER_GATE}', 'u3', 'hash-other', 'hash-other', 'UA', 'US', 90, '[]', true);
  `);
  await actAs(client, ADMIN);
});

afterAll(async () => {
  await client.close();
});

test("panel_verification renvoie les portails, les totaux et les dernières vérifications du seul serveur demandé", async () => {
  const result = await read();

  expect(result.totals).toEqual({ total: 2, last_30_days: 2, flagged: 1, role_failed: 1 });
  expect(result.gates).toHaveLength(1);
  expect(result.gates[0]).toMatchObject({ id: GATE, enabled: true, verified: 2 });
  expect(result.recent.map((row) => row.member_id).sort()).toEqual(["u1", "u2"]);
});

test("le personnel ne reçoit jamais l'IP, l'empreinte ni le user-agent, même hachés", async () => {
  const json = JSON.stringify(await read());

  expect(json).not.toContain("hash-secret");
  expect(json).not.toContain("UA-secret");
  expect(json).not.toMatch(/ip_hash|fingerprint|user_agent/);
});

test("panel_set_verification_gate coupe puis rouvre un portail, et journalise l'auteur", async () => {
  const { rows } = await client.query<{ result: Result }>(`SELECT panel_set_verification_gate('g', '${GATE}', false) AS result`);

  expect(rows[0]?.result.gates[0]?.enabled).toBe(false);

  const { rows: audit } = await client.query<{ action: string; actor_id: string; metadata: { enabled: boolean } }>(
    "SELECT action, actor_id, metadata FROM audit_event WHERE action = 'settings.verification'",
  );

  expect(audit).toHaveLength(1);
  expect(audit[0]).toMatchObject({ actor_id: "d-admin", metadata: { enabled: false } });

  await client.query(`SELECT panel_set_verification_gate('g', '${GATE}', true)`);
  expect((await read()).gates[0]?.enabled).toBe(true);
});

test("un portail d'un autre serveur ne peut pas être modifié par un administrateur de celui-ci", async () => {
  await expect(client.query(`SELECT panel_set_verification_gate('g', '${OTHER_GATE}', false)`)).rejects.toThrow(
    /invalid verification gate/,
  );

  const { rows } = await client.query<{ enabled: boolean }>(`SELECT enabled FROM verification_gate WHERE id = '${OTHER_GATE}'`);
  expect(rows[0]?.enabled).toBe(true);
});

test("une valeur manquante est refusée", async () => {
  await expect(client.query("SELECT panel_set_verification_gate('g', NULL, true)")).rejects.toThrow(/invalid verification gate/);
  await expect(client.query(`SELECT panel_set_verification_gate('g', '${GATE}', NULL)`)).rejects.toThrow(/invalid verification gate/);
});
