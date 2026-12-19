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
  assignee_discord_id: string | null;
  size: string;
  deadline: string | null;
  depends_on: string[];
};
type Todos = {
  todo: number;
  doing: number;
  done: number;
  items: Todo[];
  developers: Array<{ discord_id: string; name: string | null; avatar: string | null }>;
};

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
    INSERT INTO bot_developer (discord_id, source, display_name, avatar_url) VALUES
      ('d-dev', 'application', 'Mika', 'https://cdn.discordapp.com/avatars/1/a.png?size=64'),
      ('d-other', 'env', NULL, NULL);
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

test("dépendances : validées, sans cycle, retirées à la suppression de la tâche dont on dépend", async () => {
  const a = (await call(DEV, "panel_dev_set_todo(p_title => 'A')")).items.find((i) => i.title === "A")!;
  const b = (await call(DEV, "panel_dev_set_todo(p_title => 'B', p_depends_on => ARRAY[$1]::uuid[])", [a.id])).items.find(
    (i) => i.title === "B",
  )!;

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

  const after = await call(DEV, "panel_dev_set_todo(p_id => $1, p_action => 'delete')", [a.id]);
  expect(after.items.find((i) => i.id === b.id)?.depends_on).toEqual([]);
});

test("l'assigné est un développeur du bot : refusé sinon, retiré par une chaîne vide, et la liste donne nom et photo", async () => {
  const created = await call(DEV, "panel_dev_set_todo(p_title => 'Assignée', p_assignee_discord_id => ' d-dev ')");
  const task = created.items.find((i) => i.title === "Assignée")!;

  expect(task.assignee_discord_id).toBe("d-dev");
  expect(created.developers).toEqual([
    { discord_id: "d-dev", name: "Mika", avatar: "https://cdn.discordapp.com/avatars/1/a.png?size=64" },
    { discord_id: "d-other", name: null, avatar: null },
  ]);

  await expect(client.query("SELECT panel_dev_set_todo(p_title => 'x', p_assignee_discord_id => 'd-stranger')")).rejects.toThrow(
    /invalid assignee/,
  );
  await expect(client.query("SELECT panel_dev_set_todo(p_id => $1, p_assignee_discord_id => 'd-admin')", [task.id])).rejects.toThrow(
    /invalid assignee/,
  );

  const kept = await call(DEV, "panel_dev_set_todo(p_id => $1, p_title => 'Assignée bis')", [task.id]);
  expect(kept.items.find((i) => i.id === task.id)?.assignee_discord_id).toBe("d-dev");

  const cleared = await call(DEV, "panel_dev_set_todo(p_id => $1, p_assignee_discord_id => '')", [task.id]);
  expect(cleared.items.find((i) => i.id === task.id)?.assignee_discord_id).toBeNull();
});

test("la taille vaut medium par défaut, se change, et refuse une valeur inconnue", async () => {
  const created = await call(DEV, "panel_dev_set_todo(p_title => 'Taille')");
  const task = created.items.find((i) => i.title === "Taille")!;

  expect(task.size).toBe("medium");

  for (const size of ["small", "xl", "xxl", "medium"]) {
    const changed = await call(DEV, "panel_dev_set_todo(p_id => $1, p_size => $2)", [task.id, size]);
    expect(changed.items.find((i) => i.id === task.id)?.size).toBe(size);
  }

  await expect(client.query("SELECT panel_dev_set_todo(p_id => $1, p_size => 'huge')", [task.id])).rejects.toThrow(/invalid task/);
});

test("l'échéance se pose, reste quand on change autre chose, se retire, et les valeurs absurdes sont refusées", async () => {
  const deadline = new Date(Date.now() + 5 * 86_400_000).toISOString();
  const created = await call(DEV, "panel_dev_set_todo(p_title => 'Échéance', p_deadline => $1::timestamptz)", [deadline]);
  const task = created.items.find((i) => i.title === "Échéance")!;

  expect(new Date(task.deadline!).toISOString()).toBe(deadline);

  const renamed = await call(DEV, "panel_dev_set_todo(p_id => $1, p_priority => 'high')", [task.id]);
  expect(new Date(renamed.items.find((i) => i.id === task.id)!.deadline!).toISOString()).toBe(deadline);

  const cleared = await call(DEV, "panel_dev_set_todo(p_id => $1, p_clear_deadline => true)", [task.id]);
  expect(cleared.items.find((i) => i.id === task.id)?.deadline).toBeNull();

  await expect(
    client.query("SELECT panel_dev_set_todo(p_id => $1, p_deadline => now(), p_clear_deadline => true)", [task.id]),
  ).rejects.toThrow(/invalid task/);
  await expect(client.query("SELECT panel_dev_set_todo(p_id => $1, p_deadline => '1999-01-01')", [task.id])).rejects.toThrow(
    /invalid task/,
  );
});

test("à échéance égale la priorité prime, puis l'échéance la plus proche, les sans-échéance en dernier", async () => {
  await client.exec("DELETE FROM dev_todo");
  await call(DEV, "panel_dev_set_todo(p_title => 'sans', p_priority => 'high')");
  await call(DEV, "panel_dev_set_todo(p_title => 'loin', p_priority => 'high', p_deadline => now() + interval '9 days')");
  await call(DEV, "panel_dev_set_todo(p_title => 'proche', p_priority => 'high', p_deadline => now() + interval '1 day')");
  const all = await call(DEV, "panel_dev_set_todo(p_title => 'basse', p_priority => 'low', p_deadline => now() + interval '1 hour')");

  expect(all.items.map((i) => i.title)).toEqual(["proche", "loin", "sans", "basse"]);
});

test("changer l'échéance, l'assigné ou rouvrir la tâche réarme les rappels du bot, pas un simple changement de statut", async () => {
  await client.exec("DELETE FROM dev_todo");
  const created = await call(
    DEV,
    "panel_dev_set_todo(p_title => 'Rappel', p_assignee_discord_id => 'd-dev', p_deadline => now() + interval '1 day')",
  );
  const id = created.items[0]!.id;
  const reminded = async () =>
    (await client.query<{ n: number }>("SELECT count(reminded_24h_at)::int AS n FROM dev_todo WHERE id = $1", [id])).rows[0]!.n;

  await client.query("UPDATE dev_todo SET reminded_24h_at = now() WHERE id = $1", [id]);
  await call(DEV, "panel_dev_set_todo(p_id => $1, p_status => 'doing')", [id]);
  expect(await reminded()).toBe(1);

  await call(DEV, "panel_dev_set_todo(p_id => $1, p_status => 'done')", [id]);
  await call(DEV, "panel_dev_set_todo(p_id => $1, p_status => 'todo')", [id]);
  expect(await reminded()).toBe(0);

  await client.query("UPDATE dev_todo SET reminded_24h_at = now() WHERE id = $1", [id]);
  await call(DEV, "panel_dev_set_todo(p_id => $1, p_deadline => now() + interval '3 days')", [id]);
  expect(await reminded()).toBe(0);

  await client.query("UPDATE dev_todo SET reminded_24h_at = now() WHERE id = $1", [id]);
  await call(DEV, "panel_dev_set_todo(p_id => $1, p_assignee_discord_id => 'd-other')", [id]);
  expect(await reminded()).toBe(0);
});

test("un administrateur de serveur, un inconnu et un anonyme ne voient ni n'écrivent rien", async () => {
  for (const user of [ADMIN, null]) {
    await actAs(client, user);
    await expect(client.query("SELECT panel_dev_todos()")).rejects.toThrow(/forbidden/);
    await expect(client.query("SELECT panel_dev_set_todo(p_title => 'x')")).rejects.toThrow(/forbidden/);
  }
});
