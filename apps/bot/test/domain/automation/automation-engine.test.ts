import { expect, test } from "bun:test";

import { evaluate, matchKeyword, plan } from "@/domain/automation/automation-engine.ts";
import type { Expr, Trigger } from "@/domain/automation/automation-types.ts";
import { action, graph, message } from "./fixtures.ts";

const young: Expr = { op: "cmp", field: "account_age_days", cmp: "lt", value: 7 };
const crowded: Expr = { op: "cmp", field: "member_count", cmp: "gte", value: 100 };

test("une comparaison de nombres suit son opérateur", () => {
  const fields = { account_age_days: 7 };
  const cmp = (op: "eq" | "neq" | "gt" | "gte" | "lt" | "lte") =>
    evaluate({ op: "cmp", field: "account_age_days", cmp: op, value: 7 }, fields);

  expect([cmp("eq"), cmp("neq"), cmp("gt"), cmp("gte"), cmp("lt"), cmp("lte")]).toEqual([true, false, false, true, false, true]);
});

test("and, or et not combinent les conditions", () => {
  const fields = { account_age_days: 3, member_count: 40 };

  expect(evaluate({ op: "and", args: [young, crowded] }, fields)).toBe(false);
  expect(evaluate({ op: "or", args: [young, crowded] }, fields)).toBe(true);
  expect(evaluate({ op: "not", arg: crowded }, fields)).toBe(true);
  expect(evaluate({ op: "and", args: [young, { op: "not", arg: crowded }] }, fields)).toBe(true);
});

test("le texte se compare sans casse ni espaces en trop, les identifiants exactement, les listes par appartenance", () => {
  const fields = { keyword: "  Bonjour   Tous ", channel_id: "42", author_role_ids: ["r1", "r2"] };

  expect(evaluate({ op: "cmp", field: "keyword", cmp: "eq", value: "bonjour tous" }, fields)).toBe(true);
  expect(evaluate({ op: "cmp", field: "keyword", cmp: "contains", value: "TOUS" }, fields)).toBe(true);
  expect(evaluate({ op: "cmp", field: "channel_id", cmp: "neq", value: "43" }, fields)).toBe(true);
  expect(evaluate({ op: "cmp", field: "author_role_ids", cmp: "has", value: "r2" }, fields)).toBe(true);
  expect(evaluate({ op: "cmp", field: "author_role_ids", cmp: "not_has", value: "r3" }, fields)).toBe(true);
});

test("un champ absent ou d'un autre type ne correspond jamais, même pour un « différent de »", () => {
  expect(evaluate({ op: "cmp", field: "inconnu", cmp: "neq", value: 1 }, {})).toBe(false);
  expect(evaluate({ op: "cmp", field: "keyword", cmp: "gt", value: 1 }, { keyword: "x" })).toBe(false);
  expect(evaluate({ op: "cmp", field: "account_age_days", cmp: "has", value: "x" }, { account_age_days: 3 })).toBe(false);
});

test("plan : les actions s'enchaînent dans l'ordre", () => {
  const flow = graph({ kind: "member_join" }, [
    message("a", "b"),
    action("b", "c", { action: "add_role", roleId: "r1" }),
    action("c", null, { action: "log", text: "fait" }),
  ]);

  expect(plan(flow, {})).toEqual({
    effects: [
      { action: "send_message", channelId: "c1", text: "Salut {user}" },
      { action: "add_role", roleId: "r1" },
      { action: "log", text: "fait" },
    ],
    resume: null,
  });
});

test("plan : une condition choisit sa branche", () => {
  const flow = graph({ kind: "member_join" }, [
    { id: "if", type: "condition", expr: young, then: "new", else: "old" },
    action("new", null, { action: "log", text: "récent" }),
    action("old", null, { action: "log", text: "ancien" }),
  ]);

  expect(plan(flow, { account_age_days: 1 }).effects).toEqual([{ action: "log", text: "récent" }]);
  expect(plan(flow, { account_age_days: 400 }).effects).toEqual([{ action: "log", text: "ancien" }]);
});

test("plan : une branche vide arrête le flux sans rien faire", () => {
  const flow = graph({ kind: "member_join" }, [
    { id: "if", type: "condition", expr: young, then: "a", else: null },
    action("a", null, { action: "log", text: "x" }),
  ]);

  expect(plan(flow, { account_age_days: 400 })).toEqual({ effects: [], resume: null });
});

test("plan : un délai arrête le parcours et dit où reprendre", () => {
  const flow = graph({ kind: "member_join" }, [
    message("a", "wait"),
    { id: "wait", type: "delay", seconds: 600, next: "b" },
    action("b", null, { action: "add_role", roleId: "r1" }),
  ]);

  expect(plan(flow, {})).toEqual({
    effects: [{ action: "send_message", channelId: "c1", text: "Salut {user}" }],
    resume: { nodeId: "b", seconds: 600 },
  });
  expect(plan(flow, {}, "b")).toEqual({ effects: [{ action: "add_role", roleId: "r1" }], resume: null });
});

test("plan : un délai qui ne mène nulle part ne programme rien", () => {
  const flow = graph({ kind: "member_join" }, [{ id: "wait", type: "delay", seconds: 60, next: null }]);

  expect(plan(flow, {})).toEqual({ effects: [], resume: null });
});

test("plan : un cycle écrit à la main s'arrête après un tour", () => {
  const flow = graph({ kind: "member_join" }, [message("a", "b"), message("b", "a")]);

  expect(plan(flow, {}).effects).toHaveLength(2);
});

test("plan : un nœud inconnu arrête le parcours", () => {
  expect(plan(graph({ kind: "member_join" }, [message("a")]), {}, "absent")).toEqual({ effects: [], resume: null });
});

const keyword = (match: "contains" | "exact" | "starts", channelId: string | null = null): Trigger => ({
  kind: "message_keyword",
  keywords: ["Règles", "faq"],
  match,
  channelId,
});

test("matchKeyword : contains, exact et starts, sans casse ni espaces en trop", () => {
  expect(matchKeyword(keyword("contains"), "c1", "Où sont les RÈGLES ?")).toBe("Règles");
  expect(matchKeyword(keyword("exact"), "c1", "  faq ")).toBe("faq");
  expect(matchKeyword(keyword("exact"), "c1", "la faq")).toBeNull();
  expect(matchKeyword(keyword("starts"), "c1", "faq svp")).toBe("faq");
  expect(matchKeyword(keyword("starts"), "c1", "svp faq")).toBeNull();
});

test("matchKeyword : un salon restreint ignore les autres, un mot vide ne correspond jamais", () => {
  expect(matchKeyword(keyword("contains", "c2"), "c1", "faq")).toBeNull();
  expect(matchKeyword(keyword("contains", "c2"), "c2", "faq")).toBe("faq");
  expect(matchKeyword({ kind: "message_keyword", keywords: [" "], match: "contains", channelId: null }, "c1", "n'importe quoi")).toBeNull();
  expect(matchKeyword({ kind: "member_join" }, "c1", "faq")).toBeNull();
});
