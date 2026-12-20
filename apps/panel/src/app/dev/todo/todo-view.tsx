"use client";

import { useState, type FormEvent } from "react";
import { addTodo, removeTodo, updateTodo } from "@/app/dev/todo/actions";
import { number } from "@/lib/format";
import { describeDeadline } from "@/lib/panel-db/developer/todo-deadline";
import {
  TODO_DESCRIPTION_MAX,
  TODO_PRIORITIES,
  TODO_SIZES,
  TODO_TITLE_MAX,
  type Todo,
  type TodoDeveloper,
  type TodoPriority,
  type TodoSize,
  type TodoStatus,
  type Todos,
} from "@/lib/panel-db/developer/todos-schema";
import {
  Button,
  ConfirmDialog,
  DatePicker,
  Dropdown,
  EmptyState,
  Field,
  Icon,
  Input,
  KpiStrip,
  Segmented,
  Status,
  Tag,
  Textarea,
  useToast,
} from "@/v2";
import { utc } from "@/v2/dev-format";
import { Markdown } from "@/v2/markdown";

const STATUS_LABEL: Readonly<Record<TodoStatus, string>> = { todo: "To do", doing: "In progress", done: "Done" };
const PRIORITY_LABEL: Readonly<Record<TodoPriority, string>> = { urgent: "Urgent", high: "High", normal: "Normal", low: "Low" };
const SIZE_LABEL: Readonly<Record<TodoSize, string>> = { small: "Small", medium: "Medium", xl: "XL", xxl: "XXL" };
const STATUSES = (["todo", "doing", "done"] as const).map((value) => ({ value, label: STATUS_LABEL[value] }));
const DEADLINE_TONE = { overdue: "bad", soon: "warn", near: "warn", later: undefined } as const;
const NOBODY = "nobody";
/** Cards shown per column before "Show more": a few hundred tasks with a menu each are heavy for a phone. */
const PAGE = 50;

const ERRORS = {
  forbidden: "You are no longer a developer of the bot.",
  invalid: "That change was refused.",
  unavailable: "The change could not be saved. Try again in a moment.",
} as const;

const developerName = (developer: TodoDeveloper) => developer.name ?? developer.discordId;

interface Draft {
  id: string | null;
  title: string;
  description: string;
  priority: TodoPriority;
  size: TodoSize;
  assignee: string;
  /** ISO date (`2026-12-24`) or null. */
  due: string | null;
  /** The deadline as stored: editing the date keeps its time of day. */
  deadline: string | null;
  dependsOn: string[];
}

const EMPTY: Draft = {
  id: null,
  title: "",
  description: "",
  priority: "normal",
  size: "medium",
  assignee: "",
  due: null,
  deadline: null,
  dependsOn: [],
};

/** A day picked in the calendar becomes an end-of-day UTC deadline, or keeps the stored time of day when the day is unchanged. */
function deadlineOf(draft: Draft): string | null {
  if (draft.due === null) return null;
  if (draft.deadline && draft.deadline.slice(0, 10) === draft.due) return draft.deadline;
  return `${draft.due}T23:59:00Z`;
}

/** The developers' task board: add or edit a task, move it between statuses, set its priority, size, assignee and deadline. */
export function TodoView({ initial }: Readonly<{ initial: Todos }>) {
  const toast = useToast();
  const [todos, setTodos] = useState(initial);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [onlyUrgent, setOnlyUrgent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<Todo | null>(null);
  const [shown, setShown] = useState<Record<TodoStatus, number>>({ todo: PAGE, doing: PAGE, done: PAGE });
  const [now] = useState(() => Date.parse(initial.generatedAt));

  type Result = Awaited<ReturnType<typeof addTodo>>;

  /** Runs one action, then shows the list the database returned (or the reason it was refused). */
  async function run(action: () => Promise<Result>, message?: string, undo?: () => void): Promise<boolean> {
    setBusy(true);
    const result = await action();
    setBusy(false);
    if (!result.ok) {
      toast.bad(ERRORS[result.error]);
      return false;
    }
    setTodos(result.todos);
    if (message) toast.ok(message, undo ? { undo } : undefined);
    return true;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!draft || draft.title.trim() === "") return;
    const deadline = deadlineOf(draft);
    const done = draft.id
      ? await run(
          () =>
            updateTodo(draft.id!, {
              title: draft.title,
              description: draft.description,
              priority: draft.priority,
              size: draft.size,
              dependsOn: draft.dependsOn,
              deadline,
              // Only sent when changed: an assignee who has left the team stays as is.
              ...(draft.assignee === (todos.items.find((t) => t.id === draft.id)?.assigneeDiscordId ?? "")
                ? {}
                : { assigneeDiscordId: draft.assignee }),
            }),
          "Task saved",
        )
      : await run(
          () =>
            addTodo({
              title: draft.title,
              description: draft.description,
              priority: draft.priority,
              size: draft.size,
              assigneeDiscordId: draft.assignee,
              deadline,
              dependsOn: draft.dependsOn,
            }),
          "Task added",
        );
    if (done) setDraft(null);
  }

  function edit(item: Todo) {
    setDraft({
      id: item.id,
      title: item.title,
      description: item.description ?? "",
      priority: item.priority,
      size: item.size,
      assignee: item.assigneeDiscordId ?? "",
      due: item.deadline ? item.deadline.slice(0, 10) : null,
      deadline: item.deadline,
      dependsOn: [...item.dependsOn],
    });
  }

  function move(item: Todo, status: TodoStatus) {
    const previous = item.status;
    void run(
      () => updateTodo(item.id, { status }),
      `${item.title} moved to ${STATUS_LABEL[status]}`,
      () => {
        void run(() => updateTodo(item.id, { status: previous }));
      },
    );
  }

  const visible = (item: Todo) => !onlyUrgent || item.priority === "urgent";
  const columns = (["todo", "doing", "done"] as const).map((status) => ({
    status,
    items: todos.items.filter((item) => item.status === status && visible(item)),
  }));
  const developers = todos.developers;
  const assigneeOptions = [
    { value: NOBODY, label: "Nobody" },
    ...(draft && draft.assignee !== "" && !developers.some((d) => d.discordId === draft.assignee)
      ? [{ value: draft.assignee, label: `${draft.assignee} (left the team)` }]
      : []),
    ...developers.map((developer) => ({ value: developer.discordId, label: developerName(developer) })),
  ];

  return (
    <>
      <KpiStrip
        items={[
          { label: "To do", value: number(todos.todo), context: "Waiting to be picked up" },
          { label: "In progress", value: number(todos.doing), context: "Being worked on now" },
          { label: "Done", value: number(todos.done), context: "Shipped or closed" },
        ]}
      />
      <div className="dv-bar">
        <Segmented
          label="Filter"
          value={onlyUrgent ? "urgent" : "all"}
          onChange={(value) => setOnlyUrgent(value === "urgent")}
          options={[
            { value: "all", label: "All tasks" },
            { value: "urgent", label: "Urgent only" },
          ]}
        />
        <Button icon={draft ? "x" : "plus"} variant={draft ? "quiet" : "primary"} onClick={() => setDraft(draft ? null : EMPTY)}>
          {draft ? "Close form" : "New task"}
        </Button>
      </div>
      {draft && (
        <form className="dv-form" aria-label="Task form" onSubmit={(event) => void submit(event)}>
          <h2>{draft.id ? "Edit task" : "New task"}</h2>
          <div className="dv-form-row">
            <Field label="Title">
              {(id) => (
                <Input
                  id={id}
                  value={draft.title}
                  maxLength={TODO_TITLE_MAX}
                  placeholder="What needs doing?"
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                />
              )}
            </Field>
            <div className="fld">
              <span className="lb">Priority</span>
              <Segmented
                label="Priority"
                value={draft.priority}
                onChange={(priority) => setDraft({ ...draft, priority })}
                options={TODO_PRIORITIES.map((value) => ({ value, label: PRIORITY_LABEL[value] }))}
              />
            </div>
          </div>
          <div className="dv-form-row three">
            <div className="fld">
              <span className="lb">Assignee</span>
              <Dropdown
                label="Assignee"
                value={draft.assignee === "" ? NOBODY : draft.assignee}
                options={assigneeOptions}
                onChange={(value) => setDraft({ ...draft, assignee: value === NOBODY ? "" : value })}
              />
            </div>
            <div className="fld">
              <span className="lb">Size</span>
              <Dropdown
                label="Size"
                value={draft.size}
                options={TODO_SIZES.map((value) => ({ value, label: SIZE_LABEL[value] }))}
                onChange={(size) => setDraft({ ...draft, size })}
              />
            </div>
            <div className="fld">
              <span className="lb">Deadline (UTC)</span>
              <DatePicker label="Deadline" placeholder="No deadline" value={draft.due} onChange={(due) => setDraft({ ...draft, due })} />
            </div>
          </div>
          <div className="fld">
            <span className="lb">Depends on</span>
            <div className="dv-deps">
              {draft.dependsOn.map((id) => (
                <button
                  key={id}
                  type="button"
                  className="dv-chip"
                  aria-label={`Remove dependency ${todos.items.find((t) => t.id === id)?.title ?? id}`}
                  onClick={() => setDraft({ ...draft, dependsOn: draft.dependsOn.filter((other) => other !== id) })}
                >
                  {todos.items.find((t) => t.id === id)?.title ?? id} ×
                </button>
              ))}
              <Dropdown
                small
                label="Add a dependency"
                placeholder="Depends on…"
                value={null}
                disabled={todos.items.length === 0}
                options={todos.items
                  .filter((t) => t.id !== draft.id && !draft.dependsOn.includes(t.id))
                  .map((t) => ({ value: t.id, label: t.title }))}
                onChange={(id) => setDraft({ ...draft, dependsOn: [...draft.dependsOn, id] })}
              />
            </div>
          </div>
          <Field label="Details" hint="Markdown works: **bold**, `code`, - lists, links.">
            {(id) => (
              <Textarea
                id={id}
                rows={4}
                value={draft.description}
                maxLength={TODO_DESCRIPTION_MAX}
                placeholder="Context, links, acceptance criteria."
                onChange={(e) => setDraft({ ...draft, description: e.target.value })}
              />
            )}
          </Field>
          <div className="dv-form-actions">
            <Button variant="quiet" onClick={() => setDraft(null)}>
              Cancel
            </Button>
            <Button type="submit" busy={busy} disabled={draft.title.trim() === ""}>
              {draft.id ? "Save task" : "Add task"}
            </Button>
          </div>
        </form>
      )}
      <section className="dv-board" aria-label="Board">
        {columns.map(({ status, items }) => (
          <div className="dv-col" role="region" aria-label={STATUS_LABEL[status]} key={status}>
            <div className="dv-col-head">
              <i className={`dv-dot ${status}`} />
              <h2>{STATUS_LABEL[status]}</h2>
              <span className="n">{number(items.length)}</span>
            </div>
            {items.length === 0 && <EmptyState icon="check" title="Nothing here" />}
            {items.slice(0, shown[status]).map((item) => {
              const assigned = item.assigneeDiscordId ? developers.find((d) => d.discordId === item.assigneeDiscordId) : undefined;
              const state = item.deadline ? describeDeadline(item.deadline, now) : null;
              const blockers = item.dependsOn.map((id) => todos.items.find((t) => t.id === id)).filter((t): t is Todo => t !== undefined);
              const open = blockers.filter((t) => t.status !== "done");
              return (
                <article className={`dv-task${item.status === "done" ? " done" : ""}`} key={item.id}>
                  <div className="dv-task-title">
                    <h3>{item.title}</h3>
                    <Tag tone={item.priority === "urgent" ? "bad" : item.priority === "high" ? "warn" : undefined}>
                      {PRIORITY_LABEL[item.priority]}
                    </Tag>
                  </div>
                  {item.description && <Markdown>{item.description}</Markdown>}
                  <div className="dv-task-meta">
                    <span>{SIZE_LABEL[item.size]}</span>
                    {assigned || item.assigneeDiscordId ? (
                      <span className="dv-who">
                        <span className="av">
                          {assigned?.avatarUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element -- a Discord CDN picture of unknown size
                            <img src={assigned.avatarUrl} alt="" />
                          ) : (
                            (assigned ? developerName(assigned) : item.assigneeDiscordId!).slice(0, 2).toUpperCase()
                          )}
                        </span>
                        {assigned ? developerName(assigned) : item.assigneeDiscordId}
                      </span>
                    ) : null}
                    {state && (
                      <Status tone={item.status === "done" ? "idle" : (DEADLINE_TONE[state.level] ?? "idle")}>
                        {item.status === "done" ? utc(item.deadline) : state.label}
                      </Status>
                    )}
                  </div>
                  {blockers.length > 0 && (
                    <p className={`dv-blocked${open.length > 0 ? " bad" : ""}`}>
                      {open.length > 0 ? `Blocked by: ${open.map((t) => t.title).join(", ")}` : "Dependencies done"}
                    </p>
                  )}
                  <div className="dv-task-foot">
                    <Dropdown
                      small
                      label={`Status of ${item.title}`}
                      value={item.status}
                      options={STATUSES}
                      disabled={busy}
                      onChange={(next) => move(item, next)}
                    />
                    <span className="grow" />
                    <button type="button" className="dv-icb" aria-label={`Edit ${item.title}`} onClick={() => edit(item)}>
                      <Icon name="pen" />
                    </button>
                    <button type="button" className="dv-icb del" aria-label={`Delete ${item.title}`} onClick={() => setRemoving(item)}>
                      <Icon name="trash" />
                    </button>
                  </div>
                </article>
              );
            })}
            {items.length > shown[status] && (
              <Button variant="soft" onClick={() => setShown((current) => ({ ...current, [status]: current[status] + PAGE }))}>
                Show more ({number(items.length - shown[status])} left)
              </Button>
            )}
          </div>
        ))}
      </section>
      <ConfirmDialog
        open={removing !== null}
        danger
        busy={busy}
        title="Delete this task?"
        description={removing ? `“${removing.title}” will be removed for every developer.` : undefined}
        confirmLabel="Delete task"
        onClose={() => setRemoving(null)}
        onConfirm={() => {
          const item = removing;
          if (item) void run(() => removeTodo(item.id), "Task deleted").then(() => setRemoving(null));
        }}
      />
    </>
  );
}
