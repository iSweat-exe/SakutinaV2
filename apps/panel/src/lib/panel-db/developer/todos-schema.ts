/** Shape returned by `panel_dev_todos` and `panel_dev_set_todo`, and its validation (no I/O). */

export const TODO_STATUSES = ["todo", "doing", "done"] as const;
export type TodoStatus = (typeof TODO_STATUSES)[number];

export const TODO_PRIORITIES = ["urgent", "high", "normal", "low"] as const;
export type TodoPriority = (typeof TODO_PRIORITIES)[number];

export type Todo = Readonly<{
  id: string;
  title: string;
  description: string | null;
  status: TodoStatus;
  priority: TodoPriority;
  /** Free-text name of the developer in charge, if any. */
  assignee: string | null;
  /** Ids of the tasks this one waits for. */
  dependsOn: ReadonlyArray<string>;
  /** Discord id of the developer who last changed it. */
  updatedBy: string;
  updatedAt: string;
}>;

export type Todos = Readonly<{ todo: number; doing: number; done: number; items: ReadonlyArray<Todo> }>;

/** The limits the database enforces (it refuses anything longer, never truncates). */
export const TODO_TITLE_MAX = 200;
export const TODO_DESCRIPTION_MAX = 4000;
export const TODO_ASSIGNEE_MAX = 100;
export const TODO_DEPENDS_MAX = 20;

const count = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;
const isStatus = (value: unknown): value is TodoStatus => (TODO_STATUSES as readonly unknown[]).includes(value);
const isPriority = (value: unknown): value is TodoPriority => (TODO_PRIORITIES as readonly unknown[]).includes(value);

/** `null` for anything that does not have the expected shape. */
export function parseTodos(value: unknown): Todos | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const v = value as Record<string, unknown>;

  if (!count(v.todo) || !count(v.doing) || !count(v.done) || !Array.isArray(v.items)) {
    return null;
  }

  const items: Todo[] = [];

  for (const item of v.items as unknown[]) {
    const t = item as Record<string, unknown> | null;

    if (
      !t ||
      typeof t.id !== "string" ||
      typeof t.title !== "string" ||
      !t.title ||
      !isStatus(t.status) ||
      !isPriority(t.priority) ||
      typeof t.updated_by !== "string" ||
      typeof t.updated_at !== "string" ||
      !Array.isArray(t.depends_on) ||
      !(t.depends_on as unknown[]).every((id) => typeof id === "string")
    ) {
      return null;
    }

    items.push({
      id: t.id,
      title: t.title,
      description: typeof t.description === "string" && t.description ? t.description : null,
      status: t.status,
      priority: t.priority,
      assignee: typeof t.assignee === "string" && t.assignee ? t.assignee : null,
      dependsOn: t.depends_on as string[],
      updatedBy: t.updated_by,
      updatedAt: t.updated_at,
    });
  }

  return { todo: v.todo, doing: v.doing, done: v.done, items };
}
