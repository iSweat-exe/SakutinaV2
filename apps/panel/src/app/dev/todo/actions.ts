"use server";

import { PanelDataError, PanelForbiddenError } from "@/lib/panel-db/errors";
import { deleteDevTodo, saveDevTodo } from "@/lib/panel-db/developer/developer";
import {
  TODO_DESCRIPTION_MAX,
  TODO_PRIORITIES,
  TODO_STATUSES,
  TODO_TITLE_MAX,
  type TodoPriority,
  type TodoStatus,
  type Todos,
} from "@/lib/panel-db/developer/todos-schema";

export type TodoActionResult =
  Readonly<{ ok: true; todos: Todos }> | Readonly<{ ok: false; error: "forbidden" | "invalid" | "unavailable" }>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function failure(error: unknown): TodoActionResult {
  if (error instanceof PanelForbiddenError) {
    return { ok: false, error: "forbidden" };
  }

  return { ok: false, error: error instanceof PanelDataError && /invalid|unknown/.test(error.message) ? "invalid" : "unavailable" };
}

/** Adds a task. The database re-checks the caller is a bot developer and every value. */
export async function addTodo(input: { title: string; description: string; priority: TodoPriority }): Promise<TodoActionResult> {
  const title = typeof input?.title === "string" ? input.title.trim() : "";

  if (
    !title ||
    title.length > TODO_TITLE_MAX ||
    typeof input.description !== "string" ||
    input.description.length > TODO_DESCRIPTION_MAX ||
    !TODO_PRIORITIES.includes(input.priority)
  ) {
    return { ok: false, error: "invalid" };
  }

  try {
    return { ok: true, todos: await saveDevTodo({ title, description: input.description, priority: input.priority }) };
  } catch (error) {
    return failure(error);
  }
}

/** Changes the status and/or the priority of a task. */
export async function updateTodo(id: string, change: { status?: TodoStatus; priority?: TodoPriority }): Promise<TodoActionResult> {
  if (
    typeof id !== "string" ||
    !UUID.test(id) ||
    (change.status !== undefined && !TODO_STATUSES.includes(change.status)) ||
    (change.priority !== undefined && !TODO_PRIORITIES.includes(change.priority))
  ) {
    return { ok: false, error: "invalid" };
  }

  try {
    return { ok: true, todos: await saveDevTodo({ id, status: change.status, priority: change.priority }) };
  } catch (error) {
    return failure(error);
  }
}

export async function removeTodo(id: string): Promise<TodoActionResult> {
  if (typeof id !== "string" || !UUID.test(id)) {
    return { ok: false, error: "invalid" };
  }

  try {
    return { ok: true, todos: await deleteDevTodo(id) };
  } catch (error) {
    return failure(error);
  }
}
