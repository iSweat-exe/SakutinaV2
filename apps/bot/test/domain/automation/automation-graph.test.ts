import { expect, test } from "bun:test";

import { parseFields, parseGraph } from "@/domain/automation/automation-graph.ts";

const canonical = {
  trigger: { kind: "message_keyword", keywords: ["faq"], match: "contains", channel_id: null },
  start: "if",
  nodes: [
    {
      id: "if",
      type: "condition",
      expr: { op: "not", arg: { op: "cmp", field: "message_length", cmp: "gt", value: 500 } },
      then: "wait",
      else: null,
    },
    { id: "wait", type: "delay", seconds: 30, next: "say" },
    { id: "say", type: "action", action: "send_message", channel_id: "event", text: "Voir {channel}", next: "role" },
    { id: "role", type: "action", action: "add_role", role_id: "r1", next: "log" },
    { id: "log", type: "action", action: "log", text: "ok", next: null },
  ],
};

test("parseGraph lit la forme que la base écrit", () => {
  const flow = parseGraph(canonical);

  expect(flow?.trigger).toEqual({ kind: "message_keyword", keywords: ["faq"], match: "contains", channelId: null });
  expect(flow?.start).toBe("if");
  expect(flow?.nodes.map((node) => node.type)).toEqual(["condition", "delay", "action", "action", "action"]);
  expect(flow?.nodes[2]).toMatchObject({ action: "send_message", channelId: "event", text: "Voir {channel}", next: "role" });
});

test("parseGraph accepte les quatre déclencheurs et un graphe vide", () => {
  const triggers = [
    { kind: "member_join" },
    { kind: "member_role_added", role_id: "r1" },
    { kind: "schedule", every_minutes: 60 },
  ] as const;

  for (const trigger of triggers) {
    expect(parseGraph({ trigger, start: null, nodes: [] })?.trigger.kind).toBe(trigger.kind);
  }
});

test("parseGraph refuse ce qui n'a pas la forme attendue plutôt que de deviner", () => {
  const broken = (change: (graph: typeof canonical) => unknown) => parseGraph(change(structuredClone(canonical)));

  expect(parseGraph(null)).toBeNull();
  expect(parseGraph({})).toBeNull();
  expect(broken((g) => ({ ...g, trigger: { kind: "inconnu" } }))).toBeNull();
  expect(broken((g) => ({ ...g, trigger: { kind: "message_keyword", keywords: [1], match: "contains" } }))).toBeNull();
  expect(broken((g) => ({ ...g, start: "absent" }))).toBeNull();
  expect(broken((g) => ({ ...g, nodes: [...g.nodes, { id: "if", type: "delay", seconds: 10, next: null }] }))).toBeNull();
  expect(broken((g) => ({ ...g, nodes: g.nodes.map((n) => (n.id === "wait" ? { ...n, next: "absent" } : n)) }))).toBeNull();
  expect(broken((g) => ({ ...g, nodes: g.nodes.map((n) => (n.id === "log" ? { ...n, action: "ban" } : n)) }))).toBeNull();
  expect(broken((g) => ({ ...g, nodes: g.nodes.map((n) => (n.id === "if" ? { ...n, expr: { op: "cmp", field: 1 } } : n)) }))).toBeNull();
});

test("parseFields écarte les valeurs d'un autre type", () => {
  expect(parseFields({ a: 1, b: "x", c: ["r"], d: { nested: true }, e: [1], f: null })).toEqual({ a: 1, b: "x", c: ["r"] });
  expect(parseFields(null)).toEqual({});
});
