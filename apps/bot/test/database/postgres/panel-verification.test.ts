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
  roles: { id: string; name: string; assignable: boolean }[];
  text_channels: { id: string; name: string }[];
  totals: { total: number; last_30_days: number; flagged: number; role_failed: number };
  gates: {
    id: string;
    enabled: boolean;
    verified: number;
    status: string;
    role_name: string | null;
    role_color: number;
    channel_name: string | null;
    title: string;
  }[];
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
    INSERT INTO guild_channel (guild_id, channel_id, name, category, position) VALUES ('g', 'c1', 'verify-here', NULL, 0), ('g', 'c2', 'rules', NULL, 1), ('h', 'c9', 'autre', NULL, 0);
    INSERT INTO guild_role (guild_id, role_id, name, color, position, assignable)
      VALUES ('g', 'r1', 'Verified', 5763719, 3, true), ('g', 'r2', 'Staff', 0, 9, false), ('g', 'r3', 'Member', 0, 1, true), ('h', 'r9', 'Autre', 0, 1, true);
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

test("un portail porte le nom et la couleur de son rôle et le nom de son salon, pas seulement leurs identifiants", async () => {
  const [gate] = (await read()).gates;

  expect(gate).toMatchObject({ role_name: "Verified", role_color: 5763719, channel_name: "verify-here", status: "posted" });
});

test("le formulaire reçoit les salons et les rôles du seul serveur demandé", async () => {
  const result = await read();

  expect(result.text_channels.map((c) => c.id).sort()).toEqual(["c1", "c2"]);
  expect(result.roles.map((r) => r.id).sort()).toEqual(["r1", "r2", "r3"]);
});

const create = (gate: Record<string, unknown>) =>
  client.query<{ result: Result }>("SELECT panel_create_verification_gate('g', $1::jsonb) AS result", [JSON.stringify(gate)]);

test("panel_create_verification_gate crée un portail « pending » que le bot publiera, et journalise l'auteur", async () => {
  const { rows } = await create({ title: "Bienvenue", button_label: "Vérifier", channel_id: "c2", role_id: "r3" });
  const made = rows[0]?.result.gates.find((g) => g.title === "Bienvenue");

  expect(made).toMatchObject({ status: "pending", enabled: true, role_name: "Member", channel_name: "rules" });

  const { rows: stored } = await client.query<{ message_id: string | null; created_by: string }>(
    "SELECT message_id, created_by FROM verification_gate WHERE title = 'Bienvenue'",
  );
  expect(stored[0]).toEqual({ message_id: null, created_by: "d-admin" });

  const { rows: audit } = await client.query<{ actor_id: string }>(
    "SELECT actor_id FROM audit_event WHERE action = 'settings.verification' AND metadata ->> 'created' = 'true'",
  );
  expect(audit).toEqual([{ actor_id: "d-admin" }]);
});

test("un rôle que le bot ne peut pas donner, un salon ou un rôle d'un autre serveur, ou un texte vide sont refusés", async () => {
  const ok = { title: "T", button_label: "B", channel_id: "c1", role_id: "r1" };

  await expect(create({ ...ok, role_id: "r2" })).rejects.toThrow(/invalid roles/);
  await expect(create({ ...ok, role_id: "r9" })).rejects.toThrow(/invalid roles/);
  await expect(create({ ...ok, channel_id: "c9" })).rejects.toThrow(/invalid channel/);
  await expect(create({ ...ok, channel_id: null })).rejects.toThrow(/invalid verification gate/);
  await expect(create({ ...ok, title: " " })).rejects.toThrow(/invalid text/);
  await expect(create({ ...ok, button_label: "x".repeat(41) })).rejects.toThrow(/invalid text/);
  await expect(client.query("SELECT panel_create_verification_gate('g', NULL)")).rejects.toThrow(/invalid verification gate/);
});

test("un serveur ne peut pas avoir plus de dix portails ouverts", async () => {
  const ok = { title: "Plein", button_label: "B", channel_id: "c1", role_id: "r1" };
  let refused = false;

  for (let i = 0; i < 12 && !refused; i += 1) {
    await create(ok).catch((error: Error) => {
      refused = /too many verification gates/.test(error.message);
    });
  }

  expect(refused).toBe(true);
  expect((await read()).gates.filter((g) => g.enabled).length).toBe(10);
});
