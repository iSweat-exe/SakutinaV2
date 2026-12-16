import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { PostgresBugStore } from "@/database/postgres/repositories/postgres-bug-store.ts";
import { PostgresDeveloperStore } from "@/database/postgres/repositories/postgres-developer-store.ts";
import { BugService } from "@/domain/bugs/bug-service.ts";
import { actAs, installFakeSupabaseAuth } from "../../support/fake-supabase.ts";

const DEV = "11111111-1111-1111-1111-111111111111";
const ADMIN = "22222222-2222-2222-2222-222222222222";

type Bugs = {
  open: number;
  resolved: number;
  reports: Array<{ id: string; title: string; status: string; guild_name: string | null; resolved_by: string | null }>;
};

let client: PGlite;
let service: BugService;

const call = async <T>(user: string | null, query: string): Promise<T> => {
  await actAs(client, user);

  return (await client.query<{ value: T }>(`SELECT ${query} AS value`)).rows[0]!.value;
};

beforeAll(async () => {
  client = new PGlite();
  const db = drizzle(client) as unknown as Database;

  await migrate(db);
  await installFakeSupabaseAuth(client);
  await new PostgresDeveloperStore(db).replace([{ discordId: "d-dev", source: "application" }], new Date());
  service = new BugService(new PostgresBugStore(db), "1.2.3");
  await client.exec(`
    INSERT INTO auth.identities VALUES ('${DEV}', 'discord', 'd-dev'), ('${ADMIN}', 'discord', 'd-admin');
    INSERT INTO panel_admin (guild_id, discord_id, role) VALUES ('g1', 'd-admin', 'owner');
    INSERT INTO bot_guild (guild_id, name, owner_id, member_count, human_count, joined_at) VALUES ('g1', 'Serveur un', 'x', 10, 9, now());
  `);
});

afterAll(async () => {
  await client.close();
});

test("un rapport envoyé apparaît dans la page développeur, avec le nom du serveur et la version", async () => {
  const sent = await service.submit({
    guildId: "g1",
    userId: "u1",
    area: "professions",
    title: "Canne cassée",
    description: "Rien ne mord",
    steps: "1. Lancer",
  });

  expect(sent.ok).toBe(true);

  const bugs = await call<Bugs>(DEV, "panel_dev_bugs()");

  expect(bugs.open).toBe(1);
  expect(bugs.reports[0]).toMatchObject({ title: "Canne cassée", status: "open", guild_name: "Serveur un" });
});

test("un administrateur de serveur ne voit ni ne modifie les rapports", async () => {
  await actAs(client, ADMIN);
  await expect(client.query("SELECT panel_dev_bugs()")).rejects.toThrow(/forbidden/);

  const id = (await call<Bugs>(DEV, "panel_dev_bugs()")).reports[0]!.id;

  await actAs(client, ADMIN);
  await expect(client.query("SELECT panel_dev_set_bug_status($1, 'resolved')", [id])).rejects.toThrow(/forbidden/);
  await actAs(client, null);
  await expect(client.query("SELECT panel_dev_set_bug_status($1, 'resolved')", [id])).rejects.toThrow(/forbidden/);
});

test("le développeur résout puis rouvre un rapport, et l'action est journalisée", async () => {
  const id = (await call<Bugs>(DEV, "panel_dev_bugs()")).reports[0]!.id;

  await actAs(client, DEV);
  const resolved = (await client.query<{ value: Bugs }>("SELECT panel_dev_set_bug_status($1, 'resolved') AS value", [id])).rows[0]!.value;

  expect(resolved).toMatchObject({ open: 0, resolved: 1 });
  expect(resolved.reports[0]).toMatchObject({ status: "resolved", resolved_by: "d-dev" });

  const audit = await client.query<{ guild_id: string; actor_id: string }>(
    `SELECT guild_id, actor_id FROM audit_event WHERE action = 'bug.status'`,
  );

  expect(audit.rows).toEqual([{ guild_id: "g1", actor_id: "d-dev" }]);

  await actAs(client, DEV);
  const reopened = (await client.query<{ value: Bugs }>("SELECT panel_dev_set_bug_status($1, 'open') AS value", [id])).rows[0]!.value;

  expect(reopened).toMatchObject({ open: 1, resolved: 0 });
  expect(reopened.reports[0]!.resolved_by).toBeNull();
});

test("un statut ou un rapport invalide est refusé, jamais ignoré", async () => {
  const id = (await call<Bugs>(DEV, "panel_dev_bugs()")).reports[0]!.id;

  await actAs(client, DEV);
  await expect(client.query("SELECT panel_dev_set_bug_status($1, 'closed')", [id])).rejects.toThrow(/invalid bug status/);
  await expect(client.query("SELECT panel_dev_set_bug_status('00000000-0000-0000-0000-000000000000', 'open')")).rejects.toThrow(
    /unknown bug report/,
  );
});

test("au plus trois rapports par heure et par personne, et `/me forget` les efface tous", async () => {
  const send = (title: string) =>
    service.submit({ guildId: "g1", userId: "spammer", area: "other", title, description: "Texte", steps: null });

  expect((await send("a")).ok).toBe(true);
  expect((await send("b")).ok).toBe(true);
  expect((await send("c")).ok).toBe(true);
  expect(await send("d")).toEqual({ ok: false, reason: "rate_limited" });
  expect((await service.submit({ guildId: "g1", userId: "other", area: "other", title: "ok", description: "Texte", steps: null })).ok).toBe(
    true,
  );

  expect(await service.forget("spammer")).toBe(3);
  expect((await call<Bugs>(DEV, "panel_dev_bugs()")).reports.filter((report) => ["a", "b", "c"].includes(report.title))).toHaveLength(0);
});

test("un rapport invalide n'est pas enregistré", async () => {
  expect(await service.submit({ guildId: "g1", userId: "u2", area: "other", title: "   ", description: "x", steps: null })).toEqual({
    ok: false,
    reason: "invalid",
  });
  expect(
    await service.submit({ guildId: "g1", userId: "u2", area: "other", title: "t", description: "x".repeat(2_000), steps: null }),
  ).toEqual({
    ok: false,
    reason: "invalid",
  });
});

test("les rapports résolus depuis plus de 90 jours sont purgés, pas les autres", async () => {
  const stored = await client.query<{ id: string }>(`SELECT id FROM bug_report WHERE user_id = 'u1'`);
  const id = stored.rows[0]!.id;

  await client.query(`UPDATE bug_report SET status = 'resolved', resolved_at = now() - interval '100 days' WHERE id = $1`, [id]);
  expect(await service.purgeResolved(new Date())).toBe(1);
  expect(await service.purgeResolved(new Date())).toBe(0);
});
