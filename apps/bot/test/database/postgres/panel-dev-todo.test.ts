import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { actAs, installFakeSupabaseAuth } from "../../support/fake-supabase.ts";
import type { Json } from "../../support/json.ts";

const DEV = "11111111-1111-1111-1111-111111111111";
const ADMIN = "22222222-2222-2222-2222-222222222222";

type Todo = {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  updated_by: string;
  assignee: string | null;
  depends_on: string[];
};
type Todos = { todo: number; doing: number; done: number; items: Todo[] };

let client: PGlite;

const call = async (user: string | null, query: string, params: unknown[] = []): Promise<Todos> => {
  await actAs(client, user);

  return (await client.query<{ value: Json }>(`SELECT ${query} AS value`, params)).rows[0]!.value as unknown as Todos;
};

beforeAll(async () => {
  client = new PGlite();
  await migrate(drizzle(client) as unknown as Database);
  await installFakeSupabaseAuth(client);
  await client.exec(`
    INSERT INTO auth.identities VALUES ('${DEV}', 'discord', 'd-dev'), ('${ADMIN}', 'discord', 'd-admin');
    INSERT INTO bot_developer (discord_id, source) VALUES ('d-dev', 'application');
    INSERT INTO panel_admin (guild_id, discord_id, role) VALUES ('g', 'd-admin', 'owner');
  `);
});

afterAll(async () => {
  await client.close();
});

test("le développeur crée une tâche : statut et priorité par défaut, auteur noté", async () => {
  const todos = await call(DEV, "panel_dev_set_todo(p_title => $1, p_description => $2)", ["Corriger la pêche", "La canne se casse"]);

  expect(todos).toMatchObject({ todo: 1, doing: 0, done: 0 });
  expect(todos.items[0]).toMatchObject({
    title: "Corriger la pêche",
    description: "La canne se casse",
    status: "todo",
    priority: "normal",
    updated_by: "d-dev",
  });
});

test("on change le statut et la priorité sans toucher au reste ; l'ordre suit la priorité, les terminées en dernier", async () => {
  await call(DEV, "panel_dev_set_todo(p_title => 'Urgent', p_priority => 'urgent')");
  await call(DEV, "panel_dev_set_todo(p_title => 'Basse', p_priority => 'low')");

  const first = (await call(DEV, "panel_dev_todos()")).items.find((item) => item.title === "Corriger la pêche")!;
  const moved = await call(DEV, "panel_dev_set_todo(p_id => $1, p_status => 'done')", [first.id]);

  expect(moved).toMatchObject({ todo: 2, doing: 0, done: 1 });
  expect(moved.items.map((item) => [item.title, item.status])).toEqual([
    ["Urgent", "todo"],
    ["Basse", "todo"],
    ["Corriger la pêche", "done"],
  ]);
  expect(moved.items[2]).toMatchObject({ description: "La canne se casse", priority: "normal" });
});

test("une description envoyée vide l'efface, un titre vide ou une valeur inconnue est refusé", async () => {
  const id = (await call(DEV, "panel_dev_todos()")).items.find((item) => item.title === "Basse")!.id;

  expect(
    (await call(DEV, "panel_dev_set_todo(p_id => $1, p_description => '')", [id])).items.find((item) => item.id === id)?.description,
  ).toBeNull();

  await expect(client.query("SELECT panel_dev_set_todo(p_title => '   ')")).rejects.toThrow(/invalid task/);
  await expect(client.query("SELECT panel_dev_set_todo(p_title => 'x', p_status => 'blocked')")).rejects.toThrow(/invalid task/);
  await expect(client.query("SELECT panel_dev_set_todo(p_title => 'x', p_priority => 'asap')")).rejects.toThrow(/invalid task/);
  await expect(client.query("SELECT panel_dev_set_todo(p_title => $1)", ["x".repeat(201)])).rejects.toThrow(/invalid task/);
  await expect(client.query("SELECT panel_dev_set_todo(p_id => gen_random_uuid(), p_status => 'done')")).rejects.toThrow(/unknown task/);
  await expect(client.query("SELECT panel_dev_set_todo(p_action => 'burn')")).rejects.toThrow(/invalid action/);
});

test("la suppression retire la tâche, et un inconnu est refusé", async () => {
  const id = (await call(DEV, "panel_dev_todos()")).items.find((item) => item.title === "Basse")!.id;
  const after = await call(DEV, "panel_dev_set_todo(p_id => $1, p_action => 'delete')", [id]);

  expect(after.items.map((item) => item.title)).not.toContain("Basse");
  await expect(client.query("SELECT panel_dev_set_todo(p_id => $1, p_action => 'delete')", [id])).rejects.toThrow(/unknown task/);
});

test("assigné et dépendances : validés, sans cycle, retirés à la suppression de la tâche dont on dépend", async () => {
  const a = (await call(DEV, "panel_dev_set_todo(p_title => 'A', p_assignee => ' Sam ')")).items.find((i) => i.title === "A")!;
  const b = (await call(DEV, "panel_dev_set_todo(p_title => 'B', p_depends_on => ARRAY[$1]::uuid[])", [a.id])).items.find(
    (i) => i.title === "B",
  )!;

  expect(a.assignee).toBe("Sam");
  expect(b.depends_on).toEqual([a.id]);

  await expect(client.query("SELECT panel_dev_set_todo(p_id => $1, p_depends_on => ARRAY[$1]::uuid[])", [a.id])).rejects.toThrow(
    /invalid dependency/,
  );
  await expect(client.query("SELECT panel_dev_set_todo(p_id => $1, p_depends_on => ARRAY[$2]::uuid[])", [a.id, b.id])).rejects.toThrow(
    /invalid dependency/,
  );
  await expect(client.query("SELECT panel_dev_set_todo(p_title => 'C', p_depends_on => ARRAY[gen_random_uuid()])")).rejects.toThrow(
    /invalid dependency/,
  );
  await expect(client.query("SELECT panel_dev_set_todo(p_title => 'C', p_assignee => $1)", ["x".repeat(101)])).rejects.toThrow(
    /invalid task/,
  );

  const cleared = await call(DEV, "panel_dev_set_todo(p_id => $1, p_assignee => '')", [a.id]);
  expect(cleared.items.find((i) => i.id === a.id)?.assignee).toBeNull();

  const after = await call(DEV, "panel_dev_set_todo(p_id => $1, p_action => 'delete')", [a.id]);
  expect(after.items.find((i) => i.id === b.id)?.depends_on).toEqual([]);
});

test("un administrateur de serveur, un inconnu et un anonyme ne voient ni n'écrivent rien", async () => {
  for (const user of [ADMIN, null]) {
    await actAs(client, user);
    await expect(client.query("SELECT panel_dev_todos()")).rejects.toThrow(/forbidden/);
    await expect(client.query("SELECT panel_dev_set_todo(p_title => 'x')")).rejects.toThrow(/forbidden/);
  }
});
