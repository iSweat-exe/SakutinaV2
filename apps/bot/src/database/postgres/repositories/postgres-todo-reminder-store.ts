import { sql } from "drizzle-orm";

import type { DueTodo, ReminderThreshold, TodoReminderStore } from "@/domain/developers/todo-reminders.ts";
import type { Database } from "../connection.ts";

type Row = {
  id: string;
  title: string;
  assignee_discord_id: string;
  deadline: Date | string;
  blocked_by: string[] | null;
  reminded_24h_at: Date | string | null;
  reminded_1h_at: Date | string | null;
  reminded_late_at: Date | string | null;
};

const HOUR = 3_600_000;

/** postgres-js returns the rows themselves, PGlite wraps them. */
const rowsOf = <T>(result: unknown): T[] => (Array.isArray(result) ? result : (result as { rows: T[] }).rows) as T[];

/** The developers' TODO list (`dev_todo`) as the bot reads it to remind deadlines; the panel and `bun run todo` write it. */
export class PostgresTodoReminderStore implements TodoReminderStore {
  constructor(private readonly db: Database) {}

  async findDue(now: Date, limit: number): Promise<readonly DueTodo[]> {
    const inOneHour = new Date(now.getTime() + HOUR);
    const inOneDay = new Date(now.getTime() + 24 * HOUR);
    // Same predicate as the partial index `dev_todo_deadline_idx`, narrowed to what is actually owed at `now`.
    const result = await this.db.execute(sql`
      SELECT t.id, t.title, t.assignee_discord_id, t.deadline, t.reminded_24h_at, t.reminded_1h_at, t.reminded_late_at,
             (SELECT array_agg(d.title ORDER BY d.title) FROM dev_todo d WHERE d.id = ANY (t.depends_on) AND d.status <> 'done') AS blocked_by
      FROM dev_todo t
      WHERE t.status <> 'done' AND t.deadline IS NOT NULL AND t.assignee_discord_id IS NOT NULL AND t.reminded_late_at IS NULL
        AND t.deadline <= ${inOneDay.toISOString()}::timestamptz
        AND (t.deadline <= ${now.toISOString()}::timestamptz OR (t.deadline <= ${inOneHour.toISOString()}::timestamptz AND t.reminded_1h_at IS NULL) OR t.reminded_24h_at IS NULL)
      ORDER BY t.deadline
      LIMIT ${limit}`);

    return rowsOf<Row>(result).map((row) => ({
      id: row.id,
      title: row.title,
      assigneeDiscordId: row.assignee_discord_id,
      deadline: new Date(row.deadline),
      blockedBy: row.blocked_by ?? [],
      reminded24h: row.reminded_24h_at !== null,
      reminded1h: row.reminded_1h_at !== null,
      remindedLate: row.reminded_late_at !== null,
    }));
  }

  async claim(todo: DueTodo, threshold: ReminderThreshold, at: Date): Promise<boolean> {
    const result = await this.db.execute(sql`
      UPDATE dev_todo SET
        reminded_24h_at = coalesce(reminded_24h_at, ${at.toISOString()}::timestamptz),
        reminded_1h_at = CASE WHEN ${threshold} = '24h' THEN reminded_1h_at ELSE coalesce(reminded_1h_at, ${at.toISOString()}::timestamptz) END,
        reminded_late_at = CASE WHEN ${threshold} = 'late' THEN coalesce(reminded_late_at, ${at.toISOString()}::timestamptz) ELSE reminded_late_at END
      WHERE id = ${todo.id} AND status <> 'done' AND deadline = ${todo.deadline.toISOString()}::timestamptz AND assignee_discord_id = ${todo.assigneeDiscordId}
      RETURNING id`);

    return rowsOf(result).length > 0;
  }
}
