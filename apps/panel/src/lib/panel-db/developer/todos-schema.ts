/** Shape returned by `panel_dev_todos` and `panel_dev_set_todo`, and its validation (no I/O). */

export const TODO_STATUSES = ["todo", "doing", "done"] as const;
export type TodoStatus = (typeof TODO_STATUSES)[number];

export const TODO_PRIORITIES = ["urgent", "high", "normal", "low"] as const;
export type TodoPriority = (typeof TODO_PRIORITIES)[number];

export const TODO_SIZES = ["small", "medium", "xl", "xxl"] as const;
export type TodoSize = (typeof TODO_SIZES)[number];

/** A developer of the bot, who can be assigned a task. The name and picture are copied by the bot from Discord. */
export type TodoDeveloper = Readonly<{ discordId: string; name: string | null; avatarUrl: string | null }>;

export type Todo = Readonly<{
  id: string;
  title: string;
  description: string | null;
  status: TodoStatus;
  priority: TodoPriority;
  size: TodoSize;
  /** ISO date; the bot reminds the assignee as it nears. */
  deadline: string | null;
  /** Discord id of the developer in charge, if any (may no longer be in `developers` if they left the team). */
  assigneeDiscordId: string | null;
  /** Ids of the tasks this one waits for. */
  dependsOn: ReadonlyArray<string>;
  /** Discord id of the developer who last changed it. */
  updatedBy: string;
  updatedAt: string;
}>;

export type Todos = Readonly<{
  /** When the database answered: the clock the deadlines are read against, so the page never calls `Date.now()`. */
  generatedAt: string;
  todo: number;
  doing: number;
  done: number;
  items: ReadonlyArray<Todo>;
  developers: ReadonlyArray<TodoDeveloper>;
}>;

/** The limits the database enforces (it refuses anything longer, never truncates). */
export const TODO_TITLE_MAX = 200;
export const TODO_DESCRIPTION_MAX = 4000;
export const TODO_DISCORD_ID_MAX = 100;
export const TODO_DEPENDS_MAX = 20;

const count = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;
const isStatus = (value: unknown): value is TodoStatus => (TODO_STATUSES as readonly unknown[]).includes(value);
const isSize = (value: unknown): value is TodoSize => (TODO_SIZES as readonly unknown[]).includes(value);
const isPriority = (value: unknown): value is TodoPriority => (TODO_PRIORITIES as readonly unknown[]).includes(value);

/** `null` for anything that does not have the expected shape. */
export function parseTodos(value: unknown): Todos | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const v = value as Record<string, unknown>;

  if (
    !count(v.todo) ||
    !count(v.doing) ||
    !count(v.done) ||
    !Array.isArray(v.items) ||
    !Array.isArray(v.developers) ||
    typeof v.generated_at !== "string" ||
    Number.isNaN(Date.parse(v.generated_at))
  ) {
    return null;
  }

  const developers: TodoDeveloper[] = [];

  for (const entry of v.developers as unknown[]) {
    const d = entry as Record<string, unknown> | null;

    if (!d || typeof d.discord_id !== "string" || !d.discord_id) {
      return null;
    }

    developers.push({
      discordId: d.discord_id,
      name: typeof d.name === "string" && d.name ? d.name : null,
      avatarUrl: typeof d.avatar === "string" && d.avatar.startsWith("https://cdn.discordapp.com/") ? d.avatar : null,
    });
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
      !isSize(t.size) ||
      (t.deadline !== null && (typeof t.deadline !== "string" || Number.isNaN(Date.parse(t.deadline)))) ||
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
      size: t.size,
      deadline: typeof t.deadline === "string" ? t.deadline : null,
      assigneeDiscordId: typeof t.assignee_discord_id === "string" && t.assignee_discord_id ? t.assignee_discord_id : null,
      dependsOn: t.depends_on as string[],
      updatedBy: t.updated_by,
      updatedAt: t.updated_at,
    });
  }

  return { todo: v.todo, doing: v.doing, done: v.done, generatedAt: v.generated_at, items, developers };
}
