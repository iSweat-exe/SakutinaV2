import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { PostgresTodoReminderStore } from "@/database/postgres/repositories/postgres-todo-reminder-store.ts";
import { TodoReminderService, type TodoReminder } from "@/domain/developers/todo-reminders.ts";

const HOUR = 3_600_000;
const NOW = new Date("2026-12-19T12:00:00Z");
const at = (hours: number) => new Date(NOW.getTime() + hours * HOUR);
const DEV = "100000000000000001";

let client: PGlite;
let store: PostgresTodoReminderStore;
let sent: TodoReminder[];
let service: TodoReminderService;

const add = async (title: string, over: { status?: string; deadline?: Date | null; assignee?: string | null; dependsOn?: string[] } = {}) =>
  (
    await client.query<{ id: string }>(
      `INSERT INTO dev_todo (id, title, status, deadline, assignee_discord_id, depends_on, created_by, updated_by)
       VALUES (gen_random_uuid(), $1, $2, $3, $4, $5::uuid[], 'x', 'x') RETURNING id`,
      [
        title,
        over.status ?? "todo",
        over.deadline === null ? null : (over.deadline ?? at(10)).toISOString(),
        over.assignee === undefined ? DEV : over.assignee,
        over.dependsOn ?? [],
      ],
    )
  ).rows[0]!.id;

beforeAll(async () => {
  client = new PGlite();
  const db = drizzle(client) as unknown as Database;

  await migrate(db);
  store = new PostgresTodoReminderStore(db);
});

beforeEach(async () => {
  await client.exec("DELETE FROM dev_todo");
  sent = [];
  service = new TodoReminderService(store, async (_to, reminder) => void sent.push(reminder));
});

afterAll(async () => {
  await client.close();
});

test("seules les tâches ouvertes, assignées, avec une échéance proche sont relevées", async () => {
  await add("proche", { deadline: at(10) });
  await add("loin", { deadline: at(40) });
  await add("sans échéance", { deadline: null });
  await add("sans assigné", { assignee: null });
  await add("terminée", { status: "done" });

  expect((await store.findDue(NOW, 50)).map((row) => row.title)).toEqual(["proche"]);
});

test("un rappel par seuil, puis plus rien ; changer l'échéance les réarme", async () => {
  const id = await add("Pêche", { deadline: at(10) });

  expect(await service.run(NOW)).toBe(1);
  expect(await service.run(at(1))).toBe(0);
  expect(await service.run(at(9.5))).toBe(1);
  expect(await service.run(at(11))).toBe(1);
  expect(await service.run(at(12))).toBe(0);
  expect(sent.map((reminder) => reminder.threshold)).toEqual(["24h", "1h", "late"]);

  await client.query("UPDATE dev_todo SET deadline = $1 WHERE id = $2", [at(15).toISOString(), id]);
  expect(await service.run(at(12))).toBe(1);
  expect(sent.at(-1)?.threshold).toBe("24h");
});

test("terminer la tâche arrête les rappels, la rouvrir les rend possibles", async () => {
  const id = await add("Pêche", { deadline: at(0.5) });

  await client.query("UPDATE dev_todo SET status = 'done' WHERE id = $1", [id]);
  expect(await service.run(NOW)).toBe(0);

  await client.query("UPDATE dev_todo SET status = 'doing' WHERE id = $1", [id]);
  expect(await service.run(NOW)).toBe(1);
  expect(sent[0]?.threshold).toBe("1h");
});

test("changer l'assigné relance le nouvel assigné, un statut en cours ne réarme rien", async () => {
  const id = await add("Pêche", { deadline: at(0.5) });

  await service.run(NOW);
  await client.query("UPDATE dev_todo SET status = 'doing' WHERE id = $1", [id]);
  expect(await service.run(NOW)).toBe(0);

  await client.query("UPDATE dev_todo SET assignee_discord_id = '100000000000000002' WHERE id = $1", [id]);
  expect(await service.run(NOW)).toBe(1);
});

test("les titres des tâches non terminées dont elle dépend sont relevés avec elle", async () => {
  const open = await add("Migrer la base", { deadline: null });
  const done = await add("Écrire le test", { deadline: null, status: "done" });

  await add("Livrer", { deadline: at(5), dependsOn: [open, done] });
  await service.run(NOW);

  expect(sent[0]?.blockedBy).toEqual(["Migrer la base"]);
});

test("le lot est borné", async () => {
  for (let i = 0; i < 5; i++) {
    await add(`t${i}`, { deadline: at(1 + i) });
  }

  expect(await store.findDue(NOW, 3)).toHaveLength(3);
});
