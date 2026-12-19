"use server";

import { PanelDataError, PanelForbiddenError } from "@/lib/panel-db/errors";
import { deleteDevTodo, saveDevTodo } from "@/lib/panel-db/developer/developer";
import {
  TODO_DISCORD_ID_MAX,
  TODO_DEPENDS_MAX,
  TODO_DESCRIPTION_MAX,
  TODO_PRIORITIES,
  TODO_SIZES,
  TODO_STATUSES,
  TODO_TITLE_MAX,
  type TodoPriority,
  type TodoSize,
  type TodoStatus,
  type Todos,
} from "@/lib/panel-db/developer/todos-schema";

export type TodoActionResult =
  Readonly<{ ok: true; todos: Todos }> | Readonly<{ ok: false; error: "forbidden" | "invalid" | "unavailable" }>;

const validDeadline = (value: unknown): boolean => value === null || (typeof value === "string" && !Number.isNaN(Date.parse(value)));
const validAssignee = (value: unknown): boolean => typeof value === "string" && value.length <= TODO_DISCORD_ID_MAX;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function failure(error: unknown): TodoActionResult {
  if (error instanceof PanelForbiddenError) {
    return { ok: false, error: "forbidden" };
  }

  return { ok: false, error: error instanceof PanelDataError && /invalid|unknown/.test(error.message) ? "invalid" : "unavailable" };
}

/** Adds a task. The database re-checks the caller is a bot developer and every value. */
export async function addTodo(input: {
  title: string;
  description: string;
  priority: TodoPriority;
  size: TodoSize;
  assigneeDiscordId?: string;
  deadline?: string | null;
  dependsOn?: string[];
}): Promise<TodoActionResult> {
  const title = typeof input?.title === "string" ? input.title.trim() : "";

  if (
    !title ||
    title.length > TODO_TITLE_MAX ||
    typeof input.description !== "string" ||
    input.description.length > TODO_DESCRIPTION_MAX ||
    !TODO_PRIORITIES.includes(input.priority) ||
    !TODO_SIZES.includes(input.size) ||
    (input.assigneeDiscordId !== undefined && !validAssignee(input.assigneeDiscordId)) ||
    (input.deadline !== undefined && !validDeadline(input.deadline)) ||
    (input.dependsOn !== undefined &&
      (!Array.isArray(input.dependsOn) || input.dependsOn.length > TODO_DEPENDS_MAX || !input.dependsOn.every((d) => UUID.test(d))))
  ) {
    return { ok: false, error: "invalid" };
  }

  try {
    return {
      ok: true,
      todos: await saveDevTodo({
        title,
        description: input.description,
        priority: input.priority,
        size: input.size,
        assigneeDiscordId: input.assigneeDiscordId,
        // A new task has no deadline to clear: `null` and `undefined` both mean none.
        deadline: input.deadline ?? undefined,
        dependsOn: input.dependsOn,
      }),
    };
  } catch (error) {
    return failure(error);
  }
}

/** Changes any field of a task (`undefined` = unchanged). */
export async function updateTodo(
  id: string,
  change: {
    status?: TodoStatus;
    priority?: TodoPriority;
    size?: TodoSize;
    title?: string;
    description?: string;
    assigneeDiscordId?: string;
    /** ISO date, or `null` to remove the deadline. */
    deadline?: string | null;
    dependsOn?: string[];
  },
): Promise<TodoActionResult> {
  const title = change.title?.trim();

  if (
    typeof id !== "string" ||
    !UUID.test(id) ||
    (title !== undefined && (!title || title.length > TODO_TITLE_MAX)) ||
    (change.description !== undefined && (typeof change.description !== "string" || change.description.length > TODO_DESCRIPTION_MAX)) ||
    (change.assigneeDiscordId !== undefined && !validAssignee(change.assigneeDiscordId)) ||
    (change.deadline !== undefined && !validDeadline(change.deadline)) ||
    (change.size !== undefined && !TODO_SIZES.includes(change.size)) ||
    (change.dependsOn !== undefined &&
      (!Array.isArray(change.dependsOn) || change.dependsOn.length > TODO_DEPENDS_MAX || !change.dependsOn.every((d) => UUID.test(d)))) ||
    (change.status !== undefined && !TODO_STATUSES.includes(change.status)) ||
    (change.priority !== undefined && !TODO_PRIORITIES.includes(change.priority))
  ) {
    return { ok: false, error: "invalid" };
  }

  try {
    return { ok: true, todos: await saveDevTodo({ id, ...change, title }) };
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
