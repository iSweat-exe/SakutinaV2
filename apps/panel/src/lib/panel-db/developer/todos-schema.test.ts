import { expect, test } from "bun:test";
import { parseTodos } from "./todos-schema";

const GENERATED = "2026-12-19T12:00:00+00:00";

const developers = [
  { discord_id: "100000000000000001", name: "Mika", avatar: "https://cdn.discordapp.com/avatars/1/a.png?size=64" },
  { discord_id: "100000000000000002", name: null, avatar: "https://evil.example/a.png" },
];

const item = {
  id: "7c1a2b3c-0000-4000-8000-000000000001",
  title: "Corriger la pêche",
  description: null,
  status: "doing",
  priority: "high",
  size: "xl",
  deadline: "2026-12-20T09:00:00+00:00",
  assignee_discord_id: "100000000000000001",
  depends_on: ["7c1a2b3c-0000-4000-8000-000000000002"],
  created_by: "d-dev",
  updated_by: "d-dev",
  created_at: "2026-12-16T09:00:00+00:00",
  updated_at: "2026-12-16T10:00:00+00:00",
};

test("parseTodos accepte la forme de la fonction SQL", () => {
  expect(parseTodos({ todo: 0, doing: 1, done: 0, generated_at: GENERATED, items: [item], developers })).toEqual({
    generatedAt: GENERATED,
    todo: 0,
    doing: 1,
    done: 0,
    developers: [
      { discordId: "100000000000000001", name: "Mika", avatarUrl: "https://cdn.discordapp.com/avatars/1/a.png?size=64" },
      { discordId: "100000000000000002", name: null, avatarUrl: null },
    ],
    items: [
      {
        id: item.id,
        title: "Corriger la pêche",
        description: null,
        status: "doing",
        priority: "high",
        size: "xl",
        deadline: "2026-12-20T09:00:00+00:00",
        assigneeDiscordId: "100000000000000001",
        dependsOn: ["7c1a2b3c-0000-4000-8000-000000000002"],
        updatedBy: "d-dev",
        updatedAt: "2026-12-16T10:00:00+00:00",
      },
    ],
  });
});

test("une tâche sans assigné ni échéance est valide", () => {
  const bare = { ...item, deadline: null, assignee_discord_id: null };

  expect(parseTodos({ generated_at: GENERATED, todo: 1, doing: 0, done: 0, items: [bare], developers: [] })?.items[0]).toMatchObject({
    deadline: null,
    assigneeDiscordId: null,
    size: "xl",
  });
});

test("parseTodos refuse un statut, une priorité ou un titre invalides", () => {
  expect(
    parseTodos({ generated_at: GENERATED, todo: 0, doing: 1, done: 0, items: [{ ...item, status: "blocked" }], developers }),
  ).toBeNull();
  expect(
    parseTodos({ generated_at: GENERATED, todo: 0, doing: 1, done: 0, items: [{ ...item, priority: "asap" }], developers }),
  ).toBeNull();
  expect(parseTodos({ generated_at: GENERATED, todo: 0, doing: 1, done: 0, items: [{ ...item, title: "" }], developers })).toBeNull();
  expect(parseTodos({ generated_at: GENERATED, todo: 0, doing: 1, done: 0, items: [{ ...item, depends_on: [1] }], developers })).toBeNull();
  expect(parseTodos({ generated_at: GENERATED, todo: 0, doing: 1, done: 0, items: [{ ...item, size: "huge" }], developers })).toBeNull();
  expect(
    parseTodos({ generated_at: GENERATED, todo: 0, doing: 1, done: 0, items: [{ ...item, deadline: "soon" }], developers }),
  ).toBeNull();
  expect(parseTodos({ generated_at: GENERATED, todo: 0, doing: 1, done: 0, items: [item], developers: [{ name: "x" }] })).toBeNull();
  expect(parseTodos({ generated_at: GENERATED, todo: 0, doing: 1, done: 0, items: [item] })).toBeNull();
  expect(parseTodos({ todo: 0, doing: 1, done: 0, items: [item], developers })).toBeNull();
});
