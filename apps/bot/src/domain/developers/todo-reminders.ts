import { logger } from "@/shared/logger.ts";

/** How close the deadline is when the assignee is told: the day before, the hour before, and once it has passed. */
export type ReminderThreshold = "24h" | "1h" | "late";

const HOUR_MS = 3_600_000;

/** A task that is open, assigned and has a deadline, with what was already sent for it. */
export type DueTodo = Readonly<{
  id: string;
  title: string;
  assigneeDiscordId: string;
  deadline: Date;
  /** Titles of the tasks it depends on that are not done yet. */
  blockedBy: readonly string[];
  reminded24h: boolean;
  reminded1h: boolean;
  remindedLate: boolean;
}>;

export type TodoReminder = Readonly<{
  threshold: ReminderThreshold;
  title: string;
  deadline: Date;
  blockedBy: readonly string[];
}>;

export interface TodoReminderStore {
  /**
   * Open tasks with an assignee and a deadline that need a reminder at `now`, soonest deadline first, at most `limit`.
   * One indexed query on the deadline: the work is bounded by `limit`, never by the number of servers.
   */
  findDue(now: Date, limit: number): Promise<readonly DueTodo[]>;
  /**
   * Records that `threshold` (and the earlier ones) were sent. `false` when the task changed meanwhile (done, another
   * deadline or assignee), in which case nothing is sent: a reminder is claimed before it is sent, so it is never sent twice.
   */
  claim(todo: DueTodo, threshold: ReminderThreshold, at: Date): Promise<boolean>;
}

/** Delivers one reminder to a developer; throws when it cannot (closed private messages). */
export type TodoReminderNotifier = (discordId: string, reminder: TodoReminder) => Promise<void>;

/** The single reminder owed for this task at `now`: the most urgent threshold reached that was not sent yet, or `null`. */
export function dueReminder(todo: DueTodo, now: Date): ReminderThreshold | null {
  const left = todo.deadline.getTime() - now.getTime();

  if (left <= 0) {
    return todo.remindedLate ? null : "late";
  }

  if (left <= HOUR_MS) {
    return todo.reminded1h || todo.remindedLate ? null : "1h";
  }

  return left <= 24 * HOUR_MS && !todo.reminded24h && !todo.remindedLate ? "24h" : null;
}

/** Tasks handled per run: a backlog is spread over the next runs rather than flooding Discord in one go. */
const BATCH = 50;

/**
 * Reminds the assigned developer, in private message, as a task deadline approaches. One message per threshold: a task
 * created less than an hour before its deadline gets the 1 hour message only. A failed delivery is logged and not retried
 * (the reminder was claimed first), so a developer with closed private messages never blocks the queue.
 */
export class TodoReminderService {
  constructor(
    private readonly store: TodoReminderStore,
    private readonly notify: TodoReminderNotifier,
  ) {}

  /** Returns how many reminders were delivered. */
  async run(now: Date = new Date()): Promise<number> {
    let sent = 0;

    for (const todo of await this.store.findDue(now, BATCH)) {
      const threshold = dueReminder(todo, now);

      if (!threshold || !(await this.store.claim(todo, threshold, now))) {
        continue;
      }

      try {
        await this.notify(todo.assigneeDiscordId, { threshold, title: todo.title, deadline: todo.deadline, blockedBy: todo.blockedBy });
        sent += 1;
      } catch (error) {
        logger.warn("Could not send a TODO deadline reminder", {
          todoId: todo.id,
          threshold,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    return sent;
  }
}
