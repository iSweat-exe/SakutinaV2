import { readFileSync } from "node:fs";
import { expect, test } from "bun:test";

import { AUTOMATION_VARIABLES, variablesOf } from "@/domain/automation/automation-variables.ts";
import { ACTION_KINDS, TRIGGER_FIELDS, TRIGGER_KINDS } from "@/domain/automation/automation-types.ts";

const panel = readFileSync(new URL("../../../../panel/src/lib/automation/graph.ts", import.meta.url), "utf8");

/** The text between `marker` and the first line that is exactly `end`. */
const block = (marker: string, end: string) => {
  const start = panel.indexOf(marker);

  return panel.slice(start, panel.indexOf(`\n${end}`, start));
};

// The panel keeps its own copy of the catalogues (it never imports the bot): a copy that drifts would offer what the bot ignores.
test("the panel offers the triggers of the bot", () => {
  const listed = [...block("export const TRIGGER_KINDS", "] as const;").matchAll(/"([a-z_]+)"/g)].map((match) => match[1]);

  expect(listed).toEqual([...TRIGGER_KINDS]);
});

test("the panel lists the same event fields as the bot, for every trigger", () => {
  const fields = block("export const FIELDS", "};");

  for (const kind of TRIGGER_KINDS) {
    const start = fields.indexOf(`  ${kind}: [`);
    const section = fields.slice(start, fields.indexOf("]", fields.indexOf("[", start) + 1) + 1);
    const found = [...section.matchAll(/name: "([a-z_]+)", label: "[^"]*", kind: "([a-z]+)"/g)].map((match) => [match[1], match[2]]);

    expect(Object.fromEntries(found), kind).toEqual(TRIGGER_FIELDS[kind]);
  }
});

test("the panel lists the same variables as the bot, each with the same triggers", () => {
  const listed = block("export const TEXT_VARIABLES", "];");
  const names = [...listed.matchAll(/\{\s*name: "([a-z_.]+)"/g)].map((match) => match[1]);

  expect(names).toEqual(AUTOMATION_VARIABLES.map((variable) => variable.name));

  for (const kind of TRIGGER_KINDS) {
    const offered = [
      ...listed.matchAll(/\{\s*name: "([a-z_.]+)",\s*description: "[^"]*",\s*group: "[A-Za-z]+",\s*triggers: ([^}]*?)\s*,?\s*\}/g),
    ]
      .filter((match) =>
        match[2] === "null" || match[2] === "WITH_MEMBER" ? match[2] === "null" || kind !== "schedule" : match[2]!.includes(`"${kind}"`),
      )
      .map((match) => match[1]);

    expect(offered, kind).toEqual(variablesOf(kind).map((variable) => variable.name));
  }
});

test("the panel has a block for each action of the bot", () => {
  const labels = block("export const BLOCK_LABELS", "};");

  for (const action of ACTION_KINDS) {
    expect(labels, action).toContain(`  ${action}: "`);
  }
});
