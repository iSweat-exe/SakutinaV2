/** How a task's deadline reads next to it: "due in 2 d", "overdue by 3 h" (no I/O, `now` in ms). */
export type DeadlineState = Readonly<{ label: string; level: "overdue" | "soon" | "near" | "later" }>;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "45 min", "3 h", "2 d": the largest unit that is at least 1, rounded down so "due in 1 d" never means 47 hours. */
function span(ms: number): string {
  if (ms < HOUR) return `${Math.max(1, Math.floor(ms / MINUTE))} min`;
  if (ms < DAY) return `${Math.floor(ms / HOUR)} h`;

  return `${Math.floor(ms / DAY)} d`;
}

export function describeDeadline(deadline: string, now: number): DeadlineState {
  const left = Date.parse(deadline) - now;

  if (left <= 0) {
    return { label: `overdue by ${span(-left)}`, level: "overdue" };
  }

  return { label: `due in ${span(left)}`, level: left <= DAY ? "soon" : left <= 3 * DAY ? "near" : "later" };
}

/** The value of a `datetime-local` input (read as UTC) for this ISO date, or "". */
export function toDateTimeInput(deadline: string | null): string {
  const date = deadline ? new Date(deadline) : null;

  return date && !Number.isNaN(date.getTime()) ? date.toISOString().slice(0, 16) : "";
}

/** The ISO date for a `datetime-local` value read as UTC, `null` when it is empty. */
export function fromDateTimeInput(value: string): string | null {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) ? `${value}:00Z` : null;
}
