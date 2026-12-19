import { expect, test } from "bun:test";
import { parseTodos } from "./todos-schema";

const item = {
  id: "7c1a2b3c-0000-4000-8000-000000000001",
  title: "Corriger la pêche",
  description: null,
  status: "doing",
  priority: "high",
  assignee: "Sam",
  depends_on: ["7c1a2b3c-0000-4000-8000-000000000002"],
  created_by: "d-dev",
  updated_by: "d-dev",
  created_at: "2026-12-16T09:00:00+00:00",
  updated_at: "2026-12-16T10:00:00+00:00",
};

test("parseTodos accepte la forme de la fonction SQL", () => {
  expect(parseTodos({ todo: 0, doing: 1, done: 0, items: [item] })).toEqual({
    todo: 0,
    doing: 1,
    done: 0,
    items: [
      {
        id: item.id,
        title: "Corriger la pêche",
        description: null,
        status: "doing",
        priority: "high",
        assignee: "Sam",
        dependsOn: ["7c1a2b3c-0000-4000-8000-000000000002"],
        updatedBy: "d-dev",
        updatedAt: "2026-12-16T10:00:00+00:00",
      },
    ],
  });
});

test("parseTodos refuse un statut, une priorité ou un titre invalides", () => {
  expect(parseTodos({ todo: 0, doing: 1, done: 0, items: [{ ...item, status: "blocked" }] })).toBeNull();
  expect(parseTodos({ todo: 0, doing: 1, done: 0, items: [{ ...item, priority: "asap" }] })).toBeNull();
  expect(parseTodos({ todo: 0, doing: 1, done: 0, items: [{ ...item, title: "" }] })).toBeNull();
  expect(parseTodos({ todo: 0, doing: 1, done: 0, items: [{ ...item, depends_on: [1] }] })).toBeNull();
  expect(parseTodos({ todo: 0, doing: 1, done: 0 })).toBeNull();
});
