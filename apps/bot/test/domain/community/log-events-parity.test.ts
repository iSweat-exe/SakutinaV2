import { readFileSync } from "node:fs";
import { expect, test } from "bun:test";

import { LOG_EVENTS } from "@/domain/community/community-types.ts";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

/** Les valeurs entre guillemets d'une liste `[...]` qui suit `marker`. */
function quoted(source: string, marker: string): string[] {
  const start = source.indexOf(marker);
  const open = source.indexOf("[", start);
  const close = source.indexOf("]", open);

  return [...source.slice(open, close).matchAll(/["']([a-z_]+)["']/g)].map((match) => match[1]!);
}

// Trois copies de la même liste (bot, panneau, base) : une qui diverge casserait en silence l'enregistrement d'un réglage.
test("la liste des événements du journal est la même dans le bot, le panneau et la migration", () => {
  const panel = quoted(read("../../../../panel/src/lib/panel-db/community/community-schema.ts"), "export const LOG_EVENTS");
  const migration = quoted(read("../../../src/database/postgres/migrations/0029_server_log.sql"), "DEFAULT ARRAY");

  expect(panel).toEqual([...LOG_EVENTS]);
  expect([...migration].sort()).toEqual([...LOG_EVENTS].sort());
});

// Même garde-fou pour les genres d'événements aléatoires : bot, panneau et base (colonne, contrainte et fonction) disent la même liste.
test("la liste des genres d'événements aléatoires est la même dans le bot, le panneau et la migration", async () => {
  const { EVENT_KINDS } = await import("@/domain/community/random-events.ts");
  const panel = quoted(read("../../../../panel/src/lib/panel-db/events/events-schema.ts"), "export const EVENT_KINDS");
  const migrationSource = read("../../../src/database/postgres/migrations/0034_event_minigames_2.sql");

  expect(panel).toEqual([...EVENT_KINDS]);
  expect(quoted(migrationSource, "DEFAULT ARRAY")).toEqual([...EVENT_KINDS]);
  expect([...quoted(migrationSource, "CONSTRAINT random_event_kinds")].sort()).toEqual([...EVENT_KINDS].sort());
  expect([...quoted(migrationSource, "NOT (p_kinds <@ ARRAY")].sort()).toEqual([...EVENT_KINDS].sort());
});
