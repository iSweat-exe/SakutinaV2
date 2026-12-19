"use client";

import { useState, useTransition, type FormEvent } from "react";
import { ClipboardList, Plus, Trash2 } from "runeicons-react";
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
import {
  TODO_ASSIGNEE_MAX,
  TODO_DESCRIPTION_MAX,
  TODO_PRIORITIES,
  TODO_TITLE_MAX,
  type Todo,
  type TodoPriority,
  type TodoStatus,
  type Todos,
} from "@/lib/panel-db/developer/todos-schema";
import { utc } from "./dev-page";

const STATUS_LABEL: Readonly<Record<TodoStatus, string>> = { todo: "To do", doing: "In progress", done: "Done" };
const PRIORITY_LABEL: Readonly<Record<TodoPriority, string>> = { urgent: "Urgent", high: "High", normal: "Normal", low: "Low" };
const PRIORITY_TINT: Readonly<Record<TodoPriority, Tint>> = { urgent: "rose", high: "amber", normal: "blue", low: "neutral" };

const ERRORS = {
  forbidden: "You are no longer a developer of the bot.",
  invalid: "That change was refused.",
  unavailable: "The change could not be saved. Try again in a moment.",
} as const;

/** The developers' task list: add a task, move it between statuses, set its priority, delete it. */
export function TodoView({ initial }: Readonly<{ initial: Todos }>) {
  const [todos, setTodos] = useState(initial);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<TodoPriority>("normal");
  const [assignee, setAssignee] = useState("");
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
      () => addTodo({ title, description, priority, assignee }),
      () => {
        setTitle("");
        setDescription("");
        setPriority("normal");
        setAssignee("");
      },
    );
  }

  const columns = (["todo", "doing", "done"] as const).map((status) => ({
    status,
    items: todos.items.filter((item) => item.status === status),
  }));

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
        <form onSubmit={submit} className="grid gap-3 md:grid-cols-[1fr_12rem_auto] md:items-end">
          <div className="flex flex-col gap-1.5 md:col-span-1">
            <Label htmlFor="todo-title">Title</Label>
            <Input id="todo-title" value={title} maxLength={TODO_TITLE_MAX} onChange={(event) => setTitle(event.target.value)} required />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="todo-priority">Priority</Label>
            <Select value={priority} onValueChange={(value) => setPriority(value as TodoPriority)}>
              <SelectTrigger id="todo-priority">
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
          <Button type="submit" disabled={busy || title.trim() === ""}>
            <Plus /> Add
          </Button>
          <div className="flex flex-col gap-1.5 md:col-span-3">
            <Label htmlFor="todo-assignee">Assignee (optional)</Label>
            <Input
              id="todo-assignee"
              value={assignee}
              maxLength={TODO_ASSIGNEE_MAX}
              onChange={(event) => setAssignee(event.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5 md:col-span-3">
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
      <div className="grid gap-4 xl:grid-cols-3">
        {columns.map(({ status, items }) => (
          <Section
            key={status}
            title={STATUS_LABEL[status]}
            hint={`${number(items.length)} ${items.length === 1 ? "task" : "tasks"}`}
            flush
          >
            {items.length === 0 ? (
              <Empty icon={ClipboardList} title="Nothing here" />
            ) : (
              <ul className="divide-y">
                {items.map((item) => (
                  <TodoRow key={item.id} item={item} all={todos.items} busy={busy} run={run} />
                ))}
              </ul>
            )}
          </Section>
        ))}
      </div>
    </div>
  );
}

function TodoRow({
  item,
  all,
  busy,
  run,
}: Readonly<{
  item: Todo;
  all: ReadonlyArray<Todo>;
  busy: boolean;
  run: (action: () => ReturnType<typeof addTodo>, done?: () => void) => void;
}>) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(item.title);
  const [description, setDescription] = useState(item.description ?? "");
  const [assignee, setAssignee] = useState(item.assignee ?? "");
  const [dependsOn, setDependsOn] = useState<string[]>([...item.dependsOn]);
  const byId = new Map(all.map((todo) => [todo.id, todo]));
  const blockers = item.dependsOn.map((id) => byId.get(id)).filter((todo): todo is Todo => todo !== undefined);
  const open = blockers.filter((todo) => todo.status !== "done");
  const candidates = all.filter((todo) => todo.id !== item.id && !dependsOn.includes(todo.id));

  function startEditing() {
    setTitle(item.title);
    setDescription(item.description ?? "");
    setAssignee(item.assignee ?? "");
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
          <Input
            aria-label="Assignee"
            placeholder="Assignee"
            value={assignee}
            maxLength={TODO_ASSIGNEE_MAX}
            onChange={(event) => setAssignee(event.target.value)}
          />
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
                  () => updateTodo(item.id, { title, description, assignee, dependsOn }),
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
              className={`min-w-0 flex-1 cursor-text text-left text-sm font-medium ${item.status === "done" ? "text-muted-foreground line-through" : ""}`}
            >
              {item.title}
            </button>
            <Status tint={PRIORITY_TINT[item.priority]} dot>
              {PRIORITY_LABEL[item.priority]}
            </Status>
          </div>
          {item.description ? <Markdown>{item.description}</Markdown> : null}
          {item.assignee ? <p className="text-xs text-muted-foreground">Assigned to {item.assignee}</p> : null}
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
