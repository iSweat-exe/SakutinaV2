import { expect, test } from "bun:test";

import { MemoryTodoReminderStore } from "@/database/in-memory/memory-todo-reminder-store.ts";
import { dueReminder, TodoReminderService, type DueTodo, type TodoReminder } from "@/domain/developers/todo-reminders.ts";

const HOUR = 3_600_000;
const NOW = new Date("2026-12-19T12:00:00Z");
const at = (hours: number) => new Date(NOW.getTime() + hours * HOUR);

const todo = (over: Partial<DueTodo> = {}): DueTodo => ({
  id: "t1",
  title: "Corriger la pêche",
  assigneeDiscordId: "100000000000000001",
  deadline: at(10),
  blockedBy: [],
  reminded24h: false,
  reminded1h: false,
  remindedLate: false,
  ...over,
});

function setup(todos: DueTodo[], failing = false) {
  const store = new MemoryTodoReminderStore();
  const sent: Array<{ to: string; reminder: TodoReminder }> = [];

  store.todos = todos;

  return {
    store,
    sent,
    service: new TodoReminderService(store, async (to, reminder) => {
      if (failing) {
        throw new Error("Cannot send messages to this user");
      }

      sent.push({ to, reminder });
    }),
  };
}

test("le seuil dû est le plus urgent atteint qui n'a pas encore été envoyé", () => {
  expect(dueReminder(todo({ deadline: at(30) }), NOW)).toBeNull();
  expect(dueReminder(todo({ deadline: at(23) }), NOW)).toBe("24h");
  expect(dueReminder(todo({ deadline: at(23), reminded24h: true }), NOW)).toBeNull();
  expect(dueReminder(todo({ deadline: at(0.5), reminded24h: true }), NOW)).toBe("1h");
  expect(dueReminder(todo({ deadline: at(0.5) }), NOW)).toBe("1h");
  expect(dueReminder(todo({ deadline: at(0.5), reminded1h: true }), NOW)).toBeNull();
  expect(dueReminder(todo({ deadline: at(-2), reminded24h: true, reminded1h: true }), NOW)).toBe("late");
  expect(dueReminder(todo({ deadline: at(-2), remindedLate: true }), NOW)).toBeNull();
});

test("un message par seuil, jamais deux fois, le temps passant", async () => {
  const { service, sent, store } = setup([todo({ deadline: at(23) })]);

  expect(await service.run(NOW)).toBe(1);
  expect(await service.run(at(1))).toBe(0);
  expect(await service.run(at(22.5))).toBe(1);
  expect(await service.run(at(22.6))).toBe(0);
  expect(await service.run(at(24))).toBe(1);
  expect(await service.run(at(30))).toBe(0);
  expect(sent.map((message) => message.reminder.threshold)).toEqual(["24h", "1h", "late"]);
  expect(sent.every((message) => message.to === "100000000000000001")).toBe(true);
  expect(store.claims).toHaveLength(3);
});

test("une tâche créée à moins d'une heure de l'échéance ne reçoit que le message de l'heure", async () => {
  const { service, sent } = setup([todo({ deadline: at(0.4) })]);

  await service.run(NOW);
  await service.run(at(0.1));

  expect(sent.map((message) => message.reminder.threshold)).toEqual(["1h"]);
});

test("le message dit de quelles tâches non terminées elle dépend", async () => {
  const { service, sent } = setup([todo({ deadline: at(2), blockedBy: ["Migrer la base"] })]);

  await service.run(NOW);

  expect(sent[0]?.reminder.blockedBy).toEqual(["Migrer la base"]);
});

test("des messages privés fermés : un avertissement, pas d'exception, et la tâche n'est pas relancée à chaque passage", async () => {
  const { service, store } = setup([todo({ deadline: at(23) })], true);

  expect(await service.run(NOW)).toBe(0);
  expect(await service.run(at(0.01))).toBe(0);
  expect(store.claims).toHaveLength(1);
});

test("une tâche modifiée entre la lecture et l'envoi n'est pas signalée", async () => {
  const store = new MemoryTodoReminderStore();
  const sent: string[] = [];
  const service = new TodoReminderService(store, async (to) => void sent.push(to));
  const stale = todo({ deadline: at(5) });

  store.todos = [{ ...stale, deadline: at(48) }];
  store.findDue = async () => [stale];

  expect(await service.run(NOW)).toBe(0);
  expect(sent).toEqual([]);
});
