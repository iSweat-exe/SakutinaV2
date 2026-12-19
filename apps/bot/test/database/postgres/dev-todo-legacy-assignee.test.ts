import { PGlite } from "@electric-sql/pglite";
import { afterAll, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";

const MIGRATION = "0070_dev_todo_assignee_size_deadline.sql";
let client: PGlite;

afterAll(async () => {
  await client.close();
});

test("l'ancien assigné en texte libre : un identifiant Discord est repris, tout autre texte finit dans la description", async () => {
  client = new PGlite();
  const db = drizzle(client) as unknown as Database;

  // Apply everything before 0069, add legacy rows, then apply 0069 on top of them.
  await client.exec("CREATE TABLE schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())");
  await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [MIGRATION]);
  await migrate(db);
  await client.exec(`
    INSERT INTO dev_todo (id, title, description, assignee, created_by, updated_by) VALUES
      ('00000000-0000-4000-8000-000000000001', 'Id', 'Détails', ' 123456789012345678 ', 'x', 'x'),
      ('00000000-0000-4000-8000-000000000002', 'Nom', 'Détails', 'Sam', 'x', 'x'),
      ('00000000-0000-4000-8000-000000000003', 'Nom sans détails', NULL, 'Sam', 'x', 'x'),
      ('00000000-0000-4000-8000-000000000004', 'Personne', 'Détails', NULL, 'x', 'x');
  `);
  await client.query("DELETE FROM schema_migrations WHERE name = $1", [MIGRATION]);
  await migrate(db);

  const rows = (
    await client.query<{ title: string; description: string | null; assignee_discord_id: string | null; size: string }>(
      "SELECT title, description, assignee_discord_id, size FROM dev_todo ORDER BY id",
    )
  ).rows;

  expect(rows).toEqual([
    { title: "Id", description: "Détails", assignee_discord_id: "123456789012345678", size: "medium" },
    { title: "Nom", description: "Détails\n\nPrevious assignee: Sam", assignee_discord_id: null, size: "medium" },
    { title: "Nom sans détails", description: "Previous assignee: Sam", assignee_discord_id: null, size: "medium" },
    { title: "Personne", description: "Détails", assignee_discord_id: null, size: "medium" },
  ]);
});
