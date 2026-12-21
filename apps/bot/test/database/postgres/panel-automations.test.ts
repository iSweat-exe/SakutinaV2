import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { PostgresAutomationStore } from "@/database/postgres/repositories/postgres-automation-store.ts";
import { PostgresToolsStore } from "@/database/postgres/repositories/postgres-tools-store.ts";
import { parseGraph } from "@/domain/automation/automation-graph.ts";
import { plan } from "@/domain/automation/automation-engine.ts";
import { TRIGGER_FIELDS, TRIGGER_KINDS, type PendingRun } from "@/domain/automation/automation-types.ts";
import { actAs, installFakeSupabaseAuth } from "../../support/fake-supabase.ts";
import { list, obj, type Json } from "../../support/json.ts";

// Le refus des non-administrateurs est vérifié pour toute fonction panel_* par panel-functions.test.ts : ici, le contenu.
const ADMIN = "11111111-1111-1111-1111-111111111111";
const OTHER_ADMIN = "22222222-2222-2222-2222-222222222222";
let client: PGlite;
let store: PostgresAutomationStore;

beforeAll(async () => {
  client = new PGlite();
  const db = drizzle(client) as unknown as Database;
  const tools = new PostgresToolsStore(db);
  store = new PostgresAutomationStore(db);
  await migrate(db);
  await installFakeSupabaseAuth(client);
  await client.exec(`
    INSERT INTO auth.identities VALUES ('${ADMIN}', 'discord', 'd-admin'), ('${OTHER_ADMIN}', 'discord', 'd-other');
    INSERT INTO panel_admin (guild_id, discord_id, role) VALUES ('g', 'd-admin', 'admin'), ('h', 'd-other', 'admin');
    INSERT INTO guild_channel (guild_id, channel_id, name, category, position) VALUES ('g', 'c1', 'accueil', NULL, 0), ('h', 'c9', 'autre', NULL, 0);
  `);
  await tools.replaceRoles("g", [
    { roleId: "r1", name: "Support", color: 0, position: 3, assignable: false },
    { roleId: "r2", name: "Joueur", color: 255, position: 2, assignable: true },
    { roleId: "r3", name: "Streamer", color: 0, position: 1, assignable: true },
  ]);
  await tools.replaceRoles("h", [{ roleId: "rh", name: "Autre", color: 0, position: 1, assignable: true }]);
  await actAs(client, ADMIN);
});

beforeEach(async () => {
  await client.exec("DELETE FROM automation");
});

afterAll(async () => {
  await client.close();
});

const call = async (name: string, ...args: unknown[]): Promise<Json> => {
  const marks = args.map((_, index) => `$${index + 1}`).join(", ");

  return obj((await client.query<{ result: Json }>(`SELECT ${name}(${marks}) AS result`, args)).rows[0]!.result);
};
const save = (item: Json, guild = "g") => call("panel_set_automation", guild, JSON.stringify(item));
const refused = (item: Json, guild = "g") => expect(save(item, guild)).rejects.toThrow();
const items = (result: Json) => list(result.items);
// Found by name: two saves can share a creation time, so the position in the list is not reliable.
const saveNew = async (automation: Json) => items(await save(automation)).find((entry) => entry.name === automation.name)!;

const say = (id: string, next: string | null = null): Json => ({
  id,
  type: "action",
  action: "send_message",
  channel_id: "c1",
  text: "Bienvenue {user}",
  next,
});
const log = (id: string, next: string | null = null): Json => ({ id, type: "action", action: "log", text: "vu", next });
const flow = (nodes: Json[], trigger: Json = { kind: "member_join" }): Json => ({ trigger, start: nodes[0]?.id ?? null, nodes });
const item = (graph: Json, patch: Json = {}): Json => ({ name: "Accueil", enabled: true, graph, ...patch });

let counter = 0;
const named = (graph: Json, patch: Json = {}) => item(graph, { name: `Flux ${(counter += 1)}`, ...patch });

test("une automatisation complète est enregistrée sous sa forme canonique, journalisée avec son auteur", async () => {
  const graph = flow(
    [
      {
        id: "if",
        type: "condition",
        expr: {
          op: "and",
          args: [
            { op: "cmp", field: "account_age_days", cmp: "lt", value: 7 },
            { op: "not", arg: { op: "cmp", field: "member_count", cmp: "gt", value: 1000 } },
          ],
        },
        then: "wait",
        else: "plain",
        ignored: "x",
      },
      { id: "wait", type: "delay", seconds: 600, next: "role" },
      { id: "role", type: "action", action: "add_role", role_id: "r2", next: "say" },
      say("say", "note"),
      log("note"),
      say("plain"),
    ],
    { kind: "member_join", ignored: true },
  );
  const result = await save({ name: "Accueil", enabled: true, graph });
  const [saved] = items(result);

  expect(saved).toMatchObject({ name: "Accueil", enabled: true, trigger_kind: "member_join", run_count: 0, last_run_at: null });
  expect(obj(saved!.graph).trigger).toEqual({ kind: "member_join" });
  expect(list(obj(saved!.graph).nodes)[0]).not.toHaveProperty("ignored");
  expect(list(obj(saved!.graph).nodes)).toHaveLength(6);
  expect(
    await client.query(`SELECT 1 FROM audit_event WHERE action = 'automation.saved' AND actor_id = 'd-admin' AND guild_id = 'g'`),
  ).toHaveProperty("rows.length", 1);

  // What the panel stores is exactly what the bot's engine reads and runs.
  const parsed = parseGraph(saved!.graph);

  expect(parsed).not.toBeNull();
  expect(plan(parsed!, { account_age_days: 2, member_count: 10 }).resume).toEqual({ nodeId: "role", seconds: 600 });
  expect(plan(parsed!, { account_age_days: 400, member_count: 10 }).effects).toEqual([
    { action: "send_message", channelId: "c1", text: "Bienvenue {user}" },
  ]);
});

test("la lecture donne les plafonds, les listes à choisir et rien des autres serveurs", async () => {
  const read = await call("panel_automations", "g");

  expect(read).toMatchObject({
    limits: { max_automations: 25, max_nodes: 20, max_depth: 12, max_delays: 3, max_delay_seconds: 21600 },
    pending_runs: 0,
    recent_logs: [],
  });
  expect(list(read.roles).map((role) => obj(role).id)).toEqual(["r1", "r2", "r3"]);
  await actAs(client, OTHER_ADMIN);
  expect(items(await call("panel_automations", "h"))).toEqual([]);
  await actAs(client, ADMIN);
});

test("chaque déclencheur est validé et nettoyé", async () => {
  const kept = async (trigger: Json) => obj(obj((await saveNew(named(flow([log("x")], trigger)))).graph).trigger);

  expect(await kept({ kind: "message_keyword", keywords: [" FAQ ", "faq", "Règles"], match: "starts" })).toEqual({
    kind: "message_keyword",
    keywords: ["faq", "règles"],
    match: "starts",
    channel_id: null,
  });
  expect(await kept({ kind: "message_keyword", keywords: ["x"], match: "exact", channel_id: "c1" })).toMatchObject({ channel_id: "c1" });
  expect(await kept({ kind: "member_role_added", role_id: "r1" })).toEqual({ kind: "member_role_added", role_id: "r1" });
  expect(await kept({ kind: "schedule", every_minutes: 15 })).toEqual({ kind: "schedule", every_minutes: 15 });

  for (const trigger of [
    { kind: "inconnu" },
    {},
    { kind: "message_keyword", keywords: [], match: "contains" },
    { kind: "message_keyword", keywords: ["x"], match: "regex" },
    { kind: "message_keyword", keywords: Array.from({ length: 11 }, (_, i) => `mot${i}`), match: "contains" },
    { kind: "message_keyword", keywords: ["x".repeat(33)], match: "contains" },
    { kind: "message_keyword", keywords: ["x"], match: "contains", channel_id: "c9" },
    { kind: "member_role_added", role_id: "inconnu" },
    { kind: "member_role_added", role_id: "rh" },
    { kind: "member_role_added" },
    { kind: "schedule", every_minutes: 14 },
    { kind: "schedule", every_minutes: 10081 },
    { kind: "schedule", every_minutes: "60" },
  ]) {
    await refused(named(flow([log("x")], trigger)));
  }
});

test("les actions sont limitées à quatre, sans économie ni sanction, et leurs cibles doivent être connues du bot", async () => {
  for (const node of [
    { id: "x", type: "action", action: "ban", next: null },
    { id: "x", type: "action", action: "give_money", amount: 5, next: null },
    { id: "x", type: "action", action: "timeout", next: null },
    { ...say("x"), channel_id: "c9" },
    { ...say("x"), channel_id: "event" },
    { ...say("x"), channel_id: null },
    { ...say("x"), text: "" },
    { ...say("x"), text: "x".repeat(501) },
    { ...log("x"), text: "x".repeat(201) },
    { id: "x", type: "action", action: "add_role", role_id: "r1", next: null },
    { id: "x", type: "action", action: "add_role", role_id: "rh", next: null },
    { id: "x", type: "action", action: "remove_role", role_id: "inconnu", next: null },
    { id: "x", type: "action", action: "add_role", next: null },
    { id: "x", type: "wizard", next: null },
  ]) {
    await refused(named(flow([node])));
  }

  const ok = await save(named(flow([{ id: "x", type: "action", action: "remove_role", role_id: "r3", next: null }])));

  expect(items(ok).length).toBeGreaterThan(0);
});

test("« salon de l'événement » n'existe que pour un mot-clé, et les rôles jamais pour une planification", async () => {
  const keyword = { kind: "message_keyword", keywords: ["x"], match: "contains" };

  expect(items(await save(named(flow([{ ...say("x"), channel_id: "event" }], keyword)))).length).toBeGreaterThan(0);
  await refused(named(flow([{ ...say("x"), channel_id: "event" }], { kind: "schedule", every_minutes: 60 })));
  await refused(
    named(flow([{ id: "x", type: "action", action: "add_role", role_id: "r2", next: null }], { kind: "schedule", every_minutes: 60 })),
  );
  // Giving the very role that fires the automation would loop.
  await refused(
    named(flow([{ id: "x", type: "action", action: "add_role", role_id: "r2", next: null }], { kind: "member_role_added", role_id: "r2" })),
  );
  expect(
    items(
      await save(
        named(
          flow([{ id: "x", type: "action", action: "add_role", role_id: "r3", next: null }], { kind: "member_role_added", role_id: "r2" }),
        ),
      ),
    ).length,
  ).toBeGreaterThan(0);
});

test("les conditions : champs du déclencheur, types, profondeur et nombre de branches", async () => {
  const cond = (expr: Json, trigger: Json = { kind: "member_join" }) =>
    named(flow([{ id: "if", type: "condition", expr, then: "x", else: null }, log("x")], trigger));
  const cmp = (field: string, op: string, value: unknown): Json => ({ op: "cmp", field, cmp: op, value });

  for (const expr of [
    cmp("account_age_days", "lt", 3),
    cmp("account_age_days", "eq", -1),
    {
      op: "or",
      args: [cmp("account_age_days", "gte", 1), cmp("member_count", "lte", 5), cmp("member_count", "neq", 2), cmp("member_count", "eq", 3)],
    },
    { op: "not", arg: { op: "not", arg: cmp("member_count", "gt", 1) } },
  ]) {
    expect(items(await save(cond(expr))).length).toBeGreaterThan(0);
  }

  expect(
    items(await save(cond(cmp("keyword", "contains", "Faq"), { kind: "message_keyword", keywords: ["x"], match: "contains" }))).length,
  ).toBeGreaterThan(0);
  expect(
    items(await save(cond(cmp("author_role_ids", "has", "r1"), { kind: "message_keyword", keywords: ["x"], match: "contains" }))).length,
  ).toBeGreaterThan(0);
  expect(
    items(await save(cond(cmp("channel_id", "neq", "c9"), { kind: "message_keyword", keywords: ["x"], match: "contains" }))).length,
  ).toBeGreaterThan(0);

  for (const expr of [
    cmp("keyword", "eq", "x"),
    cmp("account_age_days", "has", 3),
    cmp("account_age_days", "lt", "3"),
    cmp("account_age_days", "lt", 3.5),
    cmp("account_age_days", "lt", 2_000_000_000),
    cmp("inconnu", "eq", 1),
    { op: "xor", args: [] },
    { op: "and", args: [cmp("member_count", "gt", 1)] },
    { op: "and", args: Array.from({ length: 5 }, () => cmp("member_count", "gt", 1)) },
    { op: "not", arg: { op: "not", arg: { op: "not", arg: cmp("member_count", "gt", 1) } } },
    { op: "not" },
    { op: "cmp", field: "member_count", value: 1 },
  ]) {
    await refused(cond(expr));
  }

  await refused(cond(cmp("member_count", "gt", 1), { kind: "schedule", every_minutes: 60 }));
  await refused(
    cond(cmp("author_role_ids", "has", "un identifiant invalide !"), { kind: "message_keyword", keywords: ["x"], match: "contains" }),
  );
});

test("la structure du graphe : liens, cycles, nœuds inaccessibles, profondeur, nombre de nœuds", async () => {
  const chain = (length: number): Json[] => Array.from({ length }, (_, i) => log(`n${i}`, i + 1 < length ? `n${i + 1}` : null));

  expect(items(await save(named(flow(chain(12))))).length).toBeGreaterThan(0);
  await refused(named(flow(chain(13))));
  await refused(named(flow(Array.from({ length: 21 }, (_, i) => log(`n${i}`)))));

  await refused(named(flow([log("a", "b"), log("b", "a")])));
  await refused(named(flow([log("a", "a")])));
  await refused(named(flow([log("a", "absent")])));
  await refused(named(flow([log("a"), log("orphan")])));
  await refused(named(flow([log("a"), log("a")])));
  await refused(named({ ...flow([log("a")]), start: null }));
  await refused(named({ ...flow([log("a")]), start: "absent" }));
  await refused(named(flow([{ ...log("A") }])));
  await refused(named(flow([{ ...log("1a") }])));
  await refused(named(flow([{ ...log("a".repeat(17)) }])));
  await refused(named({ trigger: { kind: "member_join" }, start: null, nodes: "non" }));
  await refused(named({ trigger: { kind: "member_join" }, start: null }));
  await refused(named({ nodes: [] }));
  await refused(named("pas un objet" as unknown as Json));

  // A diamond (both branches join) is a valid graph, not a cycle.
  const diamond = flow([
    { id: "if", type: "condition", expr: { op: "cmp", field: "member_count", cmp: "gt", value: 1 }, then: "a", else: "b" },
    log("a", "end"),
    log("b", "end"),
    log("end"),
  ]);

  expect(items(await save(named(diamond))).length).toBeGreaterThan(0);
  await refused(named(flow([log("a"), ...Array.from({ length: 1 }, () => ({ not: "a node" }))])));
});

test("les positions du canvas sont conservées, arrondies et bornées ; une valeur invalide est ignorée sans refuser le graphe", async () => {
  const positioned = {
    ...flow([
      { ...say("a", "b"), x: 120.6, y: -40.4 },
      { ...log("b"), x: 99999, y: -99999 },
    ]),
    trigger_pos: { x: 10, y: 20.5 },
  };
  const [saved] = items(await save(named(positioned)));
  const [first, second] = list(obj(saved!.graph).nodes);

  expect(first).toMatchObject({ id: "a", x: 121, y: -40 });
  expect(second).toMatchObject({ id: "b", x: 20000, y: -20000 });
  expect(obj(saved!.graph).trigger_pos).toEqual({ x: 10, y: 21 });
  // The bot ignores the positions and still reads the same flow.
  expect(parseGraph(saved!.graph)).toMatchObject({ start: "a", nodes: [{ id: "a" }, { id: "b" }] });

  await client.exec("DELETE FROM automation");

  // Missing, non-numeric or half-given coordinates are dropped; the rest of the node is untouched.
  const invalid = {
    ...flow([
      { ...say("a", "b"), x: "12", y: 5 },
      { ...log("c"), x: 1 },
      { ...log("b", "c"), x: null, y: null },
    ]),
    trigger_pos: { x: 1 },
  };
  const [kept] = items(await save(named(invalid)));
  const nodes = list(obj(kept!.graph).nodes);

  expect(nodes).toHaveLength(3);
  for (const node of nodes) {
    expect(node).not.toHaveProperty("x");
    expect(node).not.toHaveProperty("y");
  }
  expect(obj(kept!.graph)).not.toHaveProperty("trigger_pos");
  expect(nodes[0]).toMatchObject({ id: "a", type: "action", action: "send_message", text: "Bienvenue {user}" });

  // Positions do not weaken the validation: a broken link or a cycle is still refused, whatever the layout says.
  await refused(
    named({
      ...flow([
        { ...log("a", "b"), x: 1, y: 2 },
        { ...log("b", "a"), x: 3, y: 4 },
      ]),
      trigger_pos: { x: 0, y: 0 },
    }),
  );
  await refused(named(flow([{ ...log("a", "absent"), x: 1, y: 2 }])));
  await refused(
    named(
      flow([
        { ...log("a"), x: 1, y: 2 },
        { ...log("orphan"), x: 3, y: 4 },
      ]),
    ),
  );
});

test("les nettoyeurs de graphe ne sont appelables que par les fonctions du panneau", async () => {
  for (const name of ["automation_clean_graph", "automation_clean_graph_core", "automation_coordinate", "automation_position"]) {
    const rows = (
      await client.query<{ acl: string | null }>(
        "SELECT p.proacl::text AS acl FROM pg_proc p WHERE p.proname = $1 AND p.pronamespace = 'public'::regnamespace",
        [name],
      )
    ).rows;

    expect(rows.length).toBeGreaterThan(0);
    // A null ACL means the default (PUBLIC may execute); a revoked one never lists the PUBLIC pseudo-role (an empty grantee).
    for (const row of rows) {
      expect(row.acl).not.toBeNull();
      expect(row.acl).not.toMatch(/(^\{|,)=X/);
    }
  }
});

test("les délais : 10 s à 6 h, trois au plus, six heures en tout", async () => {
  const delay = (id: string, seconds: unknown, next: string | null): Json => ({ id, type: "delay", seconds, next });

  expect(items(await save(named(flow([delay("d", 10, "x"), log("x")])))).length).toBeGreaterThan(0);
  expect(items(await save(named(flow([delay("d", 21_600, "x"), log("x")])))).length).toBeGreaterThan(0);
  await refused(named(flow([delay("d", 9, "x"), log("x")])));
  await refused(named(flow([delay("d", 21_601, "x"), log("x")])));
  await refused(named(flow([delay("d", "60", "x"), log("x")])));
  await refused(named(flow([delay("d", 1.5, "x"), log("x")])));
  await refused(named(flow([delay("a", 12_000, "b"), delay("b", 12_000, "x"), log("x")])));
  await refused(named(flow([delay("a", 60, "b"), delay("b", 60, "c"), delay("c", 60, "d"), delay("d", 60, "x"), log("x")])));
  expect(
    items(await save(named(flow([delay("a", 7_000, "b"), delay("b", 7_000, "c"), delay("c", 7_000, "x"), log("x")])))).length,
  ).toBeGreaterThan(0);
});

test("un nom unique par serveur (sans tenir compte de la casse), une action pour être active, 25 au plus", async () => {
  const first = await save(item(flow([log("x")]), { name: "Unique" }));

  await refused(item(flow([log("x")]), { name: "UNIQUE" }));
  await refused(item(flow([log("x")]), { name: "" }));
  await refused(item(flow([log("x")]), { name: "x".repeat(61) }));
  await refused(item(flow([log("x")]), { enabled: "oui" }));
  // The same name is free in another server.
  await actAs(client, OTHER_ADMIN);
  expect(items(await save(item(flow([log("x")]), { name: "Unique" }), "h"))).toHaveLength(1);
  await actAs(client, ADMIN);

  // Switched on, an automation needs an action; off, a draft can be empty.
  await refused(named(flow([])));
  await refused(
    named(flow([{ id: "if", type: "condition", expr: { op: "cmp", field: "member_count", cmp: "gt", value: 1 }, then: null, else: null }])),
  );
  expect(items(await save(named(flow([]), { enabled: false }))).length).toBeGreaterThan(0);
  expect(items(first).some((entry) => entry.name === "Unique")).toBe(true);

  let count = items(await call("panel_automations", "g")).length;

  while (count < 25) {
    count = items(await save(named(flow([log("x")])))).length;
  }

  await refused(named(flow([log("x")])));
});

test("modifier, couper, réactiver, supprimer : les exécutions en attente suivent, tout est journalisé", async () => {
  await save(item(flow([log("x")]), { name: "Unique" }));

  const mine = await saveNew(named(flow([{ id: "d", type: "delay", seconds: 60, next: "x" }, log("x")])));
  const id = String(mine.id);
  const pending = (): PendingRun => ({
    id: crypto.randomUUID(),
    guildId: "g",
    automationId: id,
    nodeId: "x",
    memberId: "m1",
    channelId: null,
    fields: {},
    depth: 0,
    runAt: new Date("2026-12-19T12:00:00Z"),
  });

  expect(await store.addRun(pending(), 200)).toBe(true);
  expect((await call("panel_automations", "g")).pending_runs).toBe(1);

  // Replacing the graph drops what waited on the old one.
  await save({ id, name: "Renommée", enabled: true, graph: flow([log("y")]) });
  expect((await call("panel_automations", "g")).pending_runs).toBe(0);
  expect(items(await call("panel_automations", "g")).find((entry) => entry.id === id)).toMatchObject({ name: "Renommée" });
  await expect(save({ id: crypto.randomUUID(), name: "Fantôme", enabled: true, graph: flow([log("y")]) })).rejects.toThrow();
  await expect(save({ id, name: "Unique", enabled: true, graph: flow([log("y")]) })).rejects.toThrow();

  expect(await store.addRun(pending(), 200)).toBe(true);
  const off = items(await call("panel_toggle_automation", "g", id, false)).find((entry) => entry.id === id);

  expect(off).toMatchObject({ enabled: false });
  expect((await call("panel_automations", "g")).pending_runs).toBe(0);
  expect(await store.addRun(pending(), 200)).toBe(false);
  expect(items(await call("panel_toggle_automation", "g", id, true)).find((entry) => entry.id === id)).toMatchObject({ enabled: true });
  await expect(call("panel_toggle_automation", "g", crypto.randomUUID(), true)).rejects.toThrow();
  await expect(call("panel_toggle_automation", "g", id, null)).rejects.toThrow();

  expect(await store.addRun(pending(), 200)).toBe(true);
  expect(items(await call("panel_delete_automation", "g", id)).some((entry) => entry.id === id)).toBe(false);
  expect((await call("panel_automations", "g")).pending_runs).toBe(0);
  await expect(call("panel_delete_automation", "g", id)).rejects.toThrow();

  const audited = await client.query<{ action: string }>(
    `SELECT action FROM audit_event WHERE guild_id = 'g' AND actor_id = 'd-admin' AND metadata ->> 'automation_id' = $1 ORDER BY occurred_at, action`,
    [id],
  );

  expect(new Set(audited.rows.map((row) => row.action))).toEqual(new Set(["automation.saved", "automation.toggled", "automation.removed"]));
});

test("un autre serveur ne peut ni modifier, ni couper, ni supprimer une automatisation", async () => {
  const [target] = items(await save(named(flow([log("x")]))));
  const id = String(target!.id);

  await actAs(client, OTHER_ADMIN);
  await expect(save({ id, name: "Volée", enabled: true, graph: flow([log("y")]) }, "h")).rejects.toThrow();
  await expect(call("panel_toggle_automation", "h", id, false)).rejects.toThrow();
  await expect(call("panel_delete_automation", "h", id)).rejects.toThrow();
  await expect(call("panel_automations", "g")).rejects.toThrow();
  await actAs(client, ADMIN);
  expect(items(await call("panel_automations", "g")).some((entry) => entry.id === id)).toBe(true);
});

test("le journal écrit par une action est relu par le panneau, sans exposer d'autres événements", async () => {
  await client.exec(`
    INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata) VALUES
      (gen_random_uuid(), 'automation.log', 'g', now(), NULL, 'm1', '{"automation":"Accueil","text":"Bienvenue noté"}'),
      (gen_random_uuid(), 'moderation.ban', 'g', now(), 'x', 'm1', '{"text":"secret"}'),
      (gen_random_uuid(), 'automation.log', 'h', now(), NULL, 'm1', '{"automation":"Autre","text":"ailleurs"}');
  `);

  const logs = list((await call("panel_automations", "g")).recent_logs);

  expect(logs).toHaveLength(1);
  expect(logs[0]).toMatchObject({ automation: "Accueil", text: "Bienvenue noté" });
});

test("les nouveaux déclencheurs et actions sont validés puis relus par le moteur du bot", async () => {
  const embed: Json = {
    id: "e1",
    type: "action",
    action: "send_embed",
    channel_id: "dm",
    title: "Bravo {user}",
    text: "Niveau {level}",
    footer: "",
    category: "profile",
    tone: "success",
    thumbnail: "avatar",
    next: "coins",
  };
  const coins: Json = { id: "coins", type: "action", action: "give_coins", amount: 50, reason: "Niveau {level}", next: "dm" };
  const dm: Json = { id: "dm", type: "action", action: "send_dm", text: "Merci {user.name}", next: null };

  const saved = items(await save(named(flow([embed, coins, dm], { kind: "level_up" }))));
  const parsed = parseGraph(saved[0]!.graph);

  expect(parsed?.trigger.kind).toBe("level_up");
  expect(parsed?.nodes.map((node) => (node.type === "action" ? node.action : node.type))).toEqual(["send_embed", "give_coins", "send_dm"]);
  expect(list(obj(saved[0]!.graph).nodes)[0]).toMatchObject({ footer: null, title: "Bravo {user}", channel_id: "dm" });

  // Reaction triggers carry a message: reactions, pins and threads are theirs only.
  const react: Json = { id: "r", type: "action", action: "add_reaction", emoji: "🎉", next: "pin" };
  const pin: Json = { id: "pin", type: "action", action: "pin_message", next: "thread" };
  const thread: Json = { id: "thread", type: "action", action: "create_thread", name: "Discussion {user.name}", next: null };

  expect(items(await save(named(flow([react, pin, thread], { kind: "reaction_add", emoji: "⭐", channel_id: "c1" }))))).toHaveLength(2);
  await refused(named(flow([react, pin, thread], { kind: "member_join" })));
  await refused(named(flow([{ ...react, emoji: "two words", next: null }], { kind: "reaction_add" })));

  // Departures have no member left to reach; `dm` needs one.
  await refused(named(flow([dm], { kind: "member_leave" })));
  await refused(named(flow([{ id: "r", type: "action", action: "add_role", role_id: "r2", next: null }], { kind: "member_ban" })));
  await refused(named(flow([{ ...embed, channel_id: "dm", next: null }], { kind: "schedule", every_minutes: 60 })));
  await refused(named(flow([{ ...embed, channel_id: "event", next: null }], { kind: "level_up" })));
  await refused(named(flow([{ ...coins, amount: 1001, next: null }], { kind: "casino_win" })));
  await refused(named(flow([{ ...embed, category: "rainbow", next: null }], { kind: "level_up" })));
  expect(items(await save(named(flow([{ ...embed, channel_id: "c1", next: null }], { kind: "member_leave" }))))).toHaveLength(3);

  // Voice triggers: an optional channel; `event` is the voice channel.
  expect(items(await save(named(flow([say("v")], { kind: "voice_join", channel_id: null }))))).toHaveLength(4);
  await refused(named(flow([say("v")], { kind: "voice_join", channel_id: "c9" })));

  const rename: Json = {
    id: "n",
    type: "action",
    action: "rename_channel",
    channel_id: "c1",
    name: "membres-{server.members}",
    next: null,
  };
  const hook: Json = {
    id: "w",
    type: "action",
    action: "webhook_post",
    channel_id: "c1",
    username: "Sakutina",
    text: "{date}",
    next: null,
  };

  expect(items(await save(named(flow([rename], { kind: "schedule", every_minutes: 60 }))))).toHaveLength(5);
  expect(items(await save(named(flow([hook], { kind: "casino_win" }))))).toHaveLength(6);
});

test("le catalogue des champs du bot est celui de la base", async () => {
  for (const kind of TRIGGER_KINDS) {
    for (const [field, fieldKind] of Object.entries(TRIGGER_FIELDS[kind])) {
      const { rows } = await client.query<{ k: string | null }>("SELECT automation_field_kind($1, $2) AS k", [kind, field]);

      expect(rows[0]?.k, `${kind}.${field}`).toBe(fieldKind);
    }
  }

  const known = await client.query<{ k: string | null }>("SELECT automation_field_kind('member_join', 'keyword') AS k");

  expect(known.rows[0]?.k).toBeNull();
});

test("magasin PostgreSQL : sélection par déclencheur, échéances atomiques, plafond d'exécutions, effacement", async () => {
  await client.exec("DELETE FROM automation");

  const create = async (name: string, graph: Json, enabled = true) => {
    const saved = items(await save({ name, enabled, graph }));

    return String(saved.find((entry) => entry.name === name)!.id);
  };
  const joinId = await create("Arrivée", flow([log("x")]));

  await create("Coupée", flow([log("x")]), false);
  const scheduleId = await create("Horaire", flow([log("x")], { kind: "schedule", every_minutes: 15 }));

  expect((await store.enabledFor("g", "member_join")).map((a) => a.name)).toEqual(["Arrivée"]);
  expect(await store.enabledFor("h", "member_join")).toEqual([]);
  expect((await store.enabledById([joinId, scheduleId])).map((a) => a.name).sort()).toEqual(["Arrivée", "Horaire"]);
  expect(await store.enabledById([])).toEqual([]);

  // A schedule saved now is first due in 15 minutes; claiming advances it so nobody else takes it twice.
  const now = new Date();

  expect(await store.claimDueSchedules(now, 10)).toEqual([]);

  const later = new Date(now.getTime() + 16 * 60_000);
  const claimed = await store.claimDueSchedules(later, 10);

  expect(claimed.map((a) => a.name)).toEqual(["Horaire"]);
  expect(await store.claimDueSchedules(later, 10)).toEqual([]);
  expect(
    (await client.query<{ next: Date }>("SELECT next_run_at AS next FROM automation WHERE id = $1", [scheduleId])).rows[0]!.next.getTime(),
  ).toBe(later.getTime() + 15 * 60_000);

  const run = (n: number, at: string, member: string | null = "m1"): PendingRun => ({
    id: crypto.randomUUID(),
    guildId: "g",
    automationId: joinId,
    nodeId: "x",
    memberId: member,
    channelId: "c9",
    fields: { keyword: "faq", member_role_ids: ["r1"], message_length: n },
    depth: 1,
    runAt: new Date(at),
  });

  expect(await store.addRun(run(1, "2026-12-19T10:00:00Z"), 2)).toBe(true);
  expect(await store.addRun(run(2, "2026-12-19T11:00:00Z", "m2"), 2)).toBe(true);
  expect(await store.addRun(run(3, "2026-12-19T12:00:00Z"), 2)).toBe(false);
  expect(await store.addRun({ ...run(4, "2026-12-19T12:00:00Z"), automationId: crypto.randomUUID() }, 200)).toBe(false);

  const due = await store.claimDueRuns(new Date("2026-12-19T10:30:00Z"), 10);

  expect(due).toHaveLength(1);
  expect(due[0]).toMatchObject({
    guildId: "g",
    automationId: joinId,
    nodeId: "x",
    memberId: "m1",
    channelId: "c9",
    depth: 1,
    fields: { keyword: "faq", member_role_ids: ["r1"], message_length: 1 },
  });
  expect(await store.claimDueRuns(new Date("2026-12-19T10:30:00Z"), 10)).toEqual([]);

  expect(await store.forgetMember("g", "m2")).toBe(1);
  expect(await store.forgetMember("g", "m2")).toBe(0);

  await store.addRun(run(5, "2026-12-18T00:00:00Z"), 10);
  expect(await store.purgeRuns(new Date("2026-12-19T00:00:00Z"))).toBe(1);

  await store.addStats([{ id: joinId, runs: 3, at: new Date("2026-12-19T09:00:00Z") }]);
  await store.addStats([{ id: joinId, runs: 2, at: new Date("2026-12-19T10:00:00Z") }]);
  await store.addStats([]);
  expect(items(await call("panel_automations", "g")).find((entry) => entry.id === joinId)).toMatchObject({
    run_count: 5,
    last_run_at: "2026-12-19T10:00:00+00:00",
  });

  // Deleting an automation takes its waiting runs with it.
  await store.addRun(run(6, "2026-12-20T00:00:00Z"), 10);
  await call("panel_delete_automation", "g", joinId);
  expect((await call("panel_automations", "g")).pending_runs).toBe(0);
});

test("un graphe écrit à la main hors des fonctions du panneau est ignoré par le bot plutôt qu'exécuté", async () => {
  await client.exec("DELETE FROM automation");
  await client.exec(`
    INSERT INTO automation (id, guild_id, name, enabled, trigger_kind, graph, node_count, created_by, updated_by)
    VALUES (gen_random_uuid(), 'g', 'Cassée', true, 'member_join',
      '{"trigger":{"kind":"member_join"},"start":"a","nodes":[{"id":"a","type":"action","action":"ban","next":null}]}', 1, 'x', 'x')
  `);

  expect(await store.enabledFor("g", "member_join")).toEqual([]);
});
