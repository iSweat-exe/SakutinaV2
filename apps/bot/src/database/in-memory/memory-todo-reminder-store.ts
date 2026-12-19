import type { DueTodo, ReminderThreshold, TodoReminderStore } from "@/domain/developers/todo-reminders.ts";

/** Development and test storage: the tasks are whatever `todos` holds, and nothing survives a restart. */
export class MemoryTodoReminderStore implements TodoReminderStore {
  todos: DueTodo[] = [];
  readonly claims: Array<{ id: string; threshold: ReminderThreshold }> = [];

  async findDue(): Promise<readonly DueTodo[]> {
    return this.todos;
  }

  async claim(todo: DueTodo, threshold: ReminderThreshold): Promise<boolean> {
    const current = this.todos.find((candidate) => candidate.id === todo.id);

    if (!current || current.deadline.getTime() !== todo.deadline.getTime()) {
      return false;
    }

    this.claims.push({ id: todo.id, threshold });
    this.todos = this.todos.map((candidate) =>
      candidate.id === todo.id
        ? {
            ...candidate,
            reminded24h: true,
            reminded1h: threshold !== "24h" || candidate.reminded1h,
            remindedLate: threshold === "late" || candidate.remindedLate,
          }
        : candidate,
    );

    return true;
  }
}
