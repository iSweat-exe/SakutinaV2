#!/usr/bin/env bun
/**
 * `bun run todo` : read and write the developers' TODO list (`dev_todo`) from a script, so an AI agent can use it.
 * Connects with DATABASE_URL (environment or apps/bot/.env), never through the panel. See docs/dev-tools.md.
 */
import { join } from "node:path";

import { parseArgs } from "./lib/args.ts";
import { readDotenv } from "./lib/dotenv.ts";
import { path } from "./lib/paths.ts";

const STATUSES = ["todo", "doing", "done"];
const PRIORITIES = ["low", "normal", "high", "urgent"];
const AUTHOR = "agent";

type Sql = {
  (strings: TemplateStringsArray, ...values: unknown[]): Promise<Record<string, unknown>[]>;
  end: () => Promise<void>;
};

const usage = `Usage:
  bun run todo list [--status todo|doing|done] [--json]
  bun run todo show <id>
  bun run todo add "<title>" [--description "<markdown>"] [--priority low|normal|high|urgent] [--assignee <name>] [--depends-on <id,id>]
  bun run todo update <id> [--title ..] [--description ..] [--status ..] [--priority ..] [--assignee ..] [--depends-on <id,id>]`;

const die = (message: string): never => {
  console.error(message);
  process.exit(1);
};

async function connect(): Promise<Sql> {
  const url = process.env.DATABASE_URL ?? (await readDotenv(join(path.bot, ".env")))?.DATABASE_URL;

  if (!url) {
    return die("DATABASE_URL missing (environment or apps/bot/.env).");
  }

  // `postgres` is a dependency of the bot, not of the tools: resolve it from the bot.
  const { default: postgres } = (await import(Bun.resolveSync("postgres", path.bot))) as {
    default: (url: string, options: object) => Sql;
  };

  return postgres(url, { max: 1, connect_timeout: 8 });
}

const text = (value: string | true | undefined, name: string, max: number): string | undefined => {
  if (value === undefined) {
    return undefined;
  }

  if (value === true || value.length > max) {
    return die(`--${name} must be a text of at most ${max} characters.`);
  }

  return value;
};

const oneOf = (value: string | true | undefined, name: string, allowed: string[]): string | undefined => {
  if (value === undefined) {
    return undefined;
  }

  return typeof value === "string" && allowed.includes(value) ? value : die(`--${name} must be one of: ${allowed.join(", ")}.`);
};

const ids = (value: string | true | undefined): string[] | undefined => {
  if (value === undefined) {
    return undefined;
  }

  const list = value === true ? [] : value.split(",").filter(Boolean);

  return list.length <= 20 && list.every((id) => /^[0-9a-f-]{36}$/i.test(id))
    ? [...new Set(list)]
    : die("--depends-on takes up to 20 comma-separated ids.");
};

/** True when `start` (transitively) depends on `target`. */
async function reaches(sql: Sql, start: string[], target: string): Promise<boolean> {
  const rows = await sql`
    WITH RECURSIVE chain(id) AS (
      SELECT unnest(${start}::uuid[])
      UNION
      SELECT unnest(t.depends_on) FROM dev_todo t JOIN chain c ON t.id = c.id
    )
    SELECT 1 AS hit FROM chain WHERE id = ${target}::uuid`;

  return rows.length > 0;
}

async function main() {
  const { positional, options } = parseArgs(process.argv.slice(2));
  const [command, arg] = positional;

  if (!command || !["list", "show", "add", "update"].includes(command)) {
    return die(usage);
  }

  const sql = await connect();

  try {
    if (command === "list") {
      const status = oneOf(options.status, "status", STATUSES);
      const rows = await sql`
        SELECT id, title, status, priority, assignee, depends_on, updated_at FROM dev_todo
        WHERE ${status ?? null}::text IS NULL OR status = ${status ?? null}
        ORDER BY status = 'done', CASE priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END, updated_at DESC
        LIMIT 500`;

      if (options.json) {
        console.log(JSON.stringify(rows, null, 2));
      } else {
        for (const r of rows) {
          console.log(`${r.id}  [${r.status}] [${r.priority}] ${r.title}${r.assignee ? ` (@${r.assignee})` : ""}`);
        }
      }

      return;
    }

    if (command === "show") {
      const rows = await sql`SELECT * FROM dev_todo WHERE id = ${arg ?? ""}::uuid`;

      return rows[0] ? console.log(JSON.stringify(rows[0], null, 2)) : die("Unknown task.");
    }

    const title = command === "add" ? text(arg, "title", 200) : text(options.title, "title", 200);
    const description = text(options.description, "description", 4000);
    const assignee = text(options.assignee, "assignee", 100);
    const status = oneOf(options.status, "status", STATUSES);
    const priority = oneOf(options.priority, "priority", PRIORITIES);
    const dependsOn = ids(options["depends-on"]);

    if (dependsOn?.length) {
      const found = await sql`SELECT id FROM dev_todo WHERE id = ANY(${dependsOn}::uuid[])`;

      if (found.length !== dependsOn.length) {
        die("Unknown dependency.");
      }
    }

    if (command === "add") {
      if (!title) {
        die(usage);
      }

      const rows = await sql`
        INSERT INTO dev_todo (id, title, description, status, priority, assignee, depends_on, created_by, updated_by)
        VALUES (gen_random_uuid(), ${title!}, ${description || null}, ${status ?? "todo"}, ${priority ?? "normal"},
                ${assignee || null}, ${dependsOn ?? []}::uuid[], ${AUTHOR}, ${AUTHOR})
        RETURNING id`;

      return console.log(rows[0]!.id);
    }

    if (!arg) {
      die(usage);
    }

    if (dependsOn && (dependsOn.includes(arg!) || (await reaches(sql, dependsOn, arg!)))) {
      die("A task cannot depend on itself, directly or through a cycle.");
    }

    const rows = await sql`
      UPDATE dev_todo SET
        title = coalesce(${title ?? null}, title),
        description = CASE WHEN ${description ?? null}::text IS NULL THEN description ELSE nullif(${description ?? ""}, '') END,
        assignee = CASE WHEN ${assignee ?? null}::text IS NULL THEN assignee ELSE nullif(${assignee ?? ""}, '') END,
        depends_on = coalesce(${dependsOn ?? null}::uuid[], depends_on),
        status = coalesce(${status ?? null}, status),
        priority = coalesce(${priority ?? null}, priority),
        updated_by = ${AUTHOR},
        updated_at = now()
      WHERE id = ${arg!}::uuid
      RETURNING id`;

    return rows[0] ? console.log(rows[0].id) : die("Unknown task.");
  } finally {
    await sql.end();
  }
}

await main();
