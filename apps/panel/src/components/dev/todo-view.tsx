"use client";

import { useState, useTransition, type FormEvent } from "react";
import { ClipboardList, Plus, Trash2 } from "runeicons-react";
import { Person } from "@/components/dashboard/person";
import { Markdown } from "@/components/kit/markdown";
import { addTodo, removeTodo, updateTodo } from "@/app/dev/todo/actions";
import { Empty } from "@/components/kit/empty";
import { Section } from "@/components/kit/section";
import { StatTiles } from "@/components/kit/stat-tiles";
import { Status } from "@/components/kit/status";
import type { Tint } from "@/components/kit/tint";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { number } from "@/lib/format";
import { describeDeadline, fromDateTimeInput, toDateTimeInput } from "@/lib/panel-db/developer/todo-deadline";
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
import { utc } from "./dev-page";

const STATUS_LABEL: Readonly<Record<TodoStatus, string>> = { todo: "To do", doing: "In progress", done: "Done" };
const PRIORITY_LABEL: Readonly<Record<TodoPriority, string>> = { urgent: "Urgent", high: "High", normal: "Normal", low: "Low" };
const PRIORITY_TINT: Readonly<Record<TodoPriority, Tint>> = { urgent: "rose", high: "amber", normal: "blue", low: "neutral" };

const SIZE_LABEL: Readonly<Record<TodoSize, string>> = { small: "Small", medium: "Medium", xl: "XL", xxl: "XXL" };
const DEADLINE_TINT = { overdue: "rose", soon: "amber", near: "blue", later: "neutral" } as const;
/** Radix Select refuses an empty item value, so "no assignee" is this sentinel. */
const NOBODY = "nobody";
/** Rows shown per column before "Show more": 500 tasks with two menus each are heavy for a phone. */
const PAGE = 50;

const ERRORS = {
  forbidden: "You are no longer a developer of the bot.",
  invalid: "That change was refused.",
  unavailable: "The change could not be saved. Try again in a moment.",
} as const;

const developerName = (developer: TodoDeveloper) => developer.name ?? developer.discordId;

/** Picks one of the bot's developers (picture and name), or nobody. */
function DeveloperSelect({
  id,
  label,
  value,
  developers,
  disabled,
  onChange,
}: Readonly<{
  id?: string;
  label: string;
  value: string;
  developers: ReadonlyArray<TodoDeveloper>;
  disabled?: boolean;
  onChange: (discordId: string) => void;
}>) {
  const known = developers.some((developer) => developer.discordId === value);

  return (
    <Select value={value === "" ? NOBODY : value} disabled={disabled} onValueChange={(next) => onChange(next === NOBODY ? "" : next)}>
      <SelectTrigger id={id} aria-label={label} className="w-full min-w-0">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NOBODY}>Nobody</SelectItem>
        {value !== "" && !known ? (
          <SelectItem value={value}>
            <Person name={`${value} (left the team)`} avatarUrl={null} />
          </SelectItem>
        ) : null}
        {developers.map((developer) => (
          <SelectItem key={developer.discordId} value={developer.discordId}>
            <Person name={developerName(developer)} avatarUrl={developer.avatarUrl} />
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function SizeSelect({
  id,
  label,
  value,
  disabled,
  className,
  onChange,
}: Readonly<{ id?: string; label: string; value: TodoSize; disabled?: boolean; className?: string; onChange: (size: TodoSize) => void }>) {
  return (
    <Select value={value} disabled={disabled} onValueChange={(next) => onChange(next as TodoSize)}>
      <SelectTrigger id={id} aria-label={label} className={className}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {TODO_SIZES.map((size) => (
          <SelectItem key={size} value={size}>
            {SIZE_LABEL[size]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** A date and time read as UTC, with a button to remove it. */
function DeadlineInput({
  id,
  label,
  value,
  onChange,
}: Readonly<{ id?: string; label: string; value: string; onChange: (value: string) => void }>) {
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <Input
        id={id}
        aria-label={label}
        type="datetime-local"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="min-w-0"
      />
      <Button type="button" variant="ghost" size="sm" disabled={value === ""} onClick={() => onChange("")}>
        Clear
      </Button>
    </div>
  );
}

/** The developers' task list: add a task, move it between statuses, set its priority, size, assignee and deadline, delete it. */
export function TodoView({ initial }: Readonly<{ initial: Todos }>) {
  const [todos, setTodos] = useState(initial);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<TodoPriority>("normal");
  const [size, setSize] = useState<TodoSize>("medium");
  const [assignee, setAssignee] = useState("");
  const [deadline, setDeadline] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [, start] = useTransition();

  /** Runs one action, then shows the list the database returned (or the reason it was refused). */
  function run(action: () => ReturnType<typeof addTodo>, done?: () => void) {
    setError(null);
    setBusy(true);
    start(async () => {
      const result = await action();

      if (result.ok) {
        setTodos(result.todos);
        done?.();
      } else {
        setError(ERRORS[result.error]);
      }

      setBusy(false);
    });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    run(
      () => addTodo({ title, description, priority, size, assigneeDiscordId: assignee, deadline: fromDateTimeInput(deadline) }),
      () => {
        setTitle("");
        setDescription("");
        setPriority("normal");
        setSize("medium");
        setAssignee("");
        setDeadline("");
      },
    );
  }

  const columns = (["todo", "doing", "done"] as const).map((status) => ({
    status,
    items: todos.items.filter((item) => item.status === status),
  }));
  // Below `xl` the three columns would stack into one endless list: one is shown at a time, and long ones are shown by pages.
  const [column, setColumn] = useState<TodoStatus>("todo");
  const [shown, setShown] = useState<Record<TodoStatus, number>>({ todo: PAGE, doing: PAGE, done: PAGE });

  return (
    <div className="flex flex-col gap-4">
      <StatTiles
        tiles={[
          { icon: ClipboardList, tint: "blue", label: "To do", value: number(todos.todo) },
          { icon: ClipboardList, tint: "amber", label: "In progress", value: number(todos.doing) },
          { icon: ClipboardList, tint: "green", label: "Done", value: number(todos.done) },
        ]}
      />
      <Section icon={Plus} tint="violet" title="New task" hint="Bugs to fix, ideas, things to check before a release">
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_9rem_9rem_auto] lg:items-end">
          <div className="flex min-w-0 flex-col gap-1.5 sm:col-span-2 lg:col-span-1">
            <Label htmlFor="todo-title">Title</Label>
            <Input id="todo-title" value={title} maxLength={TODO_TITLE_MAX} onChange={(event) => setTitle(event.target.value)} required />
          </div>
          <div className="flex min-w-0 flex-col gap-1.5">
            <Label htmlFor="todo-priority">Priority</Label>
            <Select value={priority} onValueChange={(value) => setPriority(value as TodoPriority)}>
              <SelectTrigger id="todo-priority" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TODO_PRIORITIES.map((value) => (
                  <SelectItem key={value} value={value}>
                    {PRIORITY_LABEL[value]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex min-w-0 flex-col gap-1.5">
            <Label htmlFor="todo-size">Size</Label>
            <SizeSelect id="todo-size" label="Size" value={size} onChange={setSize} className="w-full" />
          </div>
          <Button type="submit" disabled={busy || title.trim() === ""} className="order-last sm:col-span-2 lg:order-none lg:col-span-1">
            <Plus /> Add
          </Button>
          <div className="flex min-w-0 flex-col gap-1.5 sm:col-span-1 lg:col-span-2">
            <Label htmlFor="todo-assignee">Assignee (optional)</Label>
            <DeveloperSelect id="todo-assignee" label="Assignee" value={assignee} developers={todos.developers} onChange={setAssignee} />
          </div>
          <div className="flex min-w-0 flex-col gap-1.5 sm:col-span-1 lg:col-span-2">
            <Label htmlFor="todo-deadline">Deadline (optional, UTC)</Label>
            <DeadlineInput id="todo-deadline" label="Deadline (UTC)" value={deadline} onChange={setDeadline} />
          </div>
          <div className="flex min-w-0 flex-col gap-1.5 sm:col-span-2 lg:col-span-4">
            <Label htmlFor="todo-description">Details (optional, Markdown)</Label>
            <Textarea
              id="todo-description"
              value={description}
              maxLength={TODO_DESCRIPTION_MAX}
              onChange={(event) => setDescription(event.target.value)}
              className="min-h-16"
            />
          </div>
        </form>
        {error ? (
          <p role="status" className="mt-3 text-sm text-danger">
            {error}
          </p>
        ) : null}
      </Section>
      <div role="tablist" aria-label="Status" className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1 xl:hidden">
        {columns.map(({ status, items }) => (
          <Button
            key={status}
            type="button"
            role="tab"
            aria-selected={column === status}
            variant={column === status ? "default" : "ghost"}
            size="sm"
            className="min-w-0 gap-1 px-1.5"
            onClick={() => setColumn(status)}
          >
            <span className="truncate">{STATUS_LABEL[status]}</span>
            <span className="tabular-nums opacity-70">{number(items.length)}</span>
          </Button>
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        {columns.map(({ status, items }) => (
          <Section
            key={status}
            className={status === column ? undefined : "hidden xl:flex"}
            title={STATUS_LABEL[status]}
            hint={`${number(items.length)} ${items.length === 1 ? "task" : "tasks"}`}
            flush
          >
            {items.length === 0 ? (
              <Empty icon={ClipboardList} title="Nothing here" />
            ) : (
              <ul className="divide-y">
                {items.slice(0, shown[status]).map((item) => (
                  <TodoRow
                    key={item.id}
                    item={item}
                    all={todos.items}
                    developers={todos.developers}
                    now={Date.parse(todos.generatedAt)}
                    busy={busy}
                    run={run}
                  />
                ))}
              </ul>
            )}
            {items.length > shown[status] ? (
              <div className="border-t p-3">
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  onClick={() => setShown((current) => ({ ...current, [status]: current[status] + PAGE }))}
                >
                  Show more ({number(items.length - shown[status])} left)
                </Button>
              </div>
            ) : null}
          </Section>
        ))}
      </div>
    </div>
  );
}

function TodoRow({
  item,
  all,
  developers,
  now,
  busy,
  run,
}: Readonly<{
  item: Todo;
  all: ReadonlyArray<Todo>;
  developers: ReadonlyArray<TodoDeveloper>;
  now: number;
  busy: boolean;
  run: (action: () => ReturnType<typeof addTodo>, done?: () => void) => void;
}>) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(item.title);
  const [description, setDescription] = useState(item.description ?? "");
  const [assignee, setAssignee] = useState(item.assigneeDiscordId ?? "");
  const [size, setSize] = useState(item.size);
  const [deadline, setDeadline] = useState(toDateTimeInput(item.deadline));
  const [dependsOn, setDependsOn] = useState<string[]>([...item.dependsOn]);
  const byId = new Map(all.map((todo) => [todo.id, todo]));
  const blockers = item.dependsOn.map((id) => byId.get(id)).filter((todo): todo is Todo => todo !== undefined);
  const open = blockers.filter((todo) => todo.status !== "done");
  const assigned = item.assigneeDiscordId ? developers.find((developer) => developer.discordId === item.assigneeDiscordId) : undefined;
  const state = item.deadline ? describeDeadline(item.deadline, now) : null;
  const candidates = all.filter((todo) => todo.id !== item.id && !dependsOn.includes(todo.id));

  function startEditing() {
    setTitle(item.title);
    setDescription(item.description ?? "");
    setAssignee(item.assigneeDiscordId ?? "");
    setSize(item.size);
    setDeadline(toDateTimeInput(item.deadline));
    setDependsOn([...item.dependsOn]);
    setEditing(true);
  }

  return (
    <li className="flex flex-col gap-2 px-4 py-3">
      {editing ? (
        <div className="flex flex-col gap-2">
          <Input aria-label="Title" value={title} maxLength={TODO_TITLE_MAX} onChange={(event) => setTitle(event.target.value)} />
          <Textarea
            aria-label="Details (Markdown)"
            value={description}
            maxLength={TODO_DESCRIPTION_MAX}
            onChange={(event) => setDescription(event.target.value)}
            className="min-h-24"
          />
          <div className="grid gap-2">
            <DeveloperSelect label={`Assignee of ${item.title}`} value={assignee} developers={developers} onChange={setAssignee} />
            <SizeSelect label={`Size of ${item.title}`} value={size} onChange={setSize} className="w-full" />
            <DeadlineInput label={`Deadline of ${item.title} (UTC)`} value={deadline} onChange={setDeadline} />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {dependsOn.map((id) => (
              <Button
                key={id}
                type="button"
                variant="outline"
                size="sm"
                aria-label={`Remove dependency ${byId.get(id)?.title ?? id}`}
                onClick={() => setDependsOn(dependsOn.filter((other) => other !== id))}
              >
                {byId.get(id)?.title ?? id} ×
              </Button>
            ))}
            <Select value="" onValueChange={(id) => setDependsOn([...dependsOn, id])} disabled={candidates.length === 0}>
              <SelectTrigger className="h-8 w-48" aria-label={`Add a dependency to ${item.title}`}>
                <SelectValue placeholder="Depends on…" />
              </SelectTrigger>
              <SelectContent>
                {candidates.map((todo) => (
                  <SelectItem key={todo.id} value={todo.id}>
                    {todo.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              disabled={busy || title.trim() === ""}
              onClick={() =>
                run(
                  () =>
                    updateTodo(item.id, {
                      title,
                      description,
                      size,
                      dependsOn,
                      // Only sent when changed: an assignee who has left the team stays as is.
                      ...(assignee === (item.assigneeDiscordId ?? "") ? {} : { assigneeDiscordId: assignee }),
                      deadline: fromDateTimeInput(deadline),
                    }),
                  () => setEditing(false),
                )
              }
            >
              Save
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex items-start gap-2">
            <button
              type="button"
              onClick={startEditing}
              className={`min-w-0 flex-1 cursor-text text-left text-sm font-medium break-words ${item.status === "done" ? "text-muted-foreground line-through" : ""}`}
            >
              {item.title}
            </button>
            <Status tint={PRIORITY_TINT[item.priority]} dot>
              {PRIORITY_LABEL[item.priority]}
            </Status>
          </div>
          {item.description ? <Markdown>{item.description}</Markdown> : null}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Status>{SIZE_LABEL[item.size]}</Status>
            {state ? (
              <Status tint={item.status === "done" ? "neutral" : DEADLINE_TINT[state.level]} dot={item.status !== "done"}>
                {item.status === "done" ? utc(item.deadline) : state.label}
              </Status>
            ) : null}
            {item.assigneeDiscordId ? (
              <Person
                name={assigned ? developerName(assigned) : item.assigneeDiscordId}
                avatarUrl={assigned?.avatarUrl ?? null}
                className="text-xs"
              />
            ) : null}
          </div>
          {blockers.length > 0 ? (
            <p className={`text-xs ${open.length > 0 ? "text-danger" : "text-muted-foreground"}`}>
              {open.length > 0 ? `Blocked by: ${open.map((todo) => todo.title).join(", ")}` : "Dependencies done"}
            </p>
          ) : null}
        </>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={item.status}
          disabled={busy}
          onValueChange={(value) => run(() => updateTodo(item.id, { status: value as TodoStatus }))}
        >
          <SelectTrigger className="h-8 w-36" aria-label={`Status of ${item.title}`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(["todo", "doing", "done"] as const).map((value) => (
              <SelectItem key={value} value={value}>
                {STATUS_LABEL[value]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={item.priority}
          disabled={busy}
          onValueChange={(value) => run(() => updateTodo(item.id, { priority: value as TodoPriority }))}
        >
          <SelectTrigger className="h-8 w-28" aria-label={`Priority of ${item.title}`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TODO_PRIORITIES.map((value) => (
              <SelectItem key={value} value={value}>
                {PRIORITY_LABEL[value]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button variant="ghost" size="sm" disabled={busy || editing} onClick={startEditing}>
          Edit
        </Button>
        <Button
          variant="ghost"
          size="icon"
          disabled={busy}
          aria-label={`Delete ${item.title}`}
          onClick={() => run(() => removeTodo(item.id))}
        >
          <Trash2 />
        </Button>
        <span className="ml-auto text-xs text-muted-foreground">{utc(item.updatedAt)}</span>
      </div>
    </li>
  );
}
