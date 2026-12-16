/** Shape returned by `panel_dev_bugs` and `panel_dev_set_bug_status`, and its validation (no I/O). */

export type BugStatus = "open" | "resolved";

/** One report sent with `/bug report`. */
export type BugReport = Readonly<{
  id: string;
  guildId: string;
  /** `null` when the bot has left the server since. */
  guildName: string | null;
  userId: string;
  area: string;
  title: string;
  description: string;
  steps: string | null;
  appVersion: string | null;
  status: BugStatus;
  createdAt: string;
  resolvedAt: string | null;
  resolvedBy: string | null;
}>;

export type BugReports = Readonly<{ open: number; resolved: number; reports: ReadonlyArray<BugReport> }>;

const count = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;
const text = (value: unknown): value is string => typeof value === "string" && value.length > 0;
const optional = (value: unknown): string | null => (text(value) ? value : null);

function parseReport(value: unknown): BugReport | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const v = value as Record<string, unknown>;

  if (
    !text(v.id) ||
    !text(v.guild_id) ||
    !text(v.user_id) ||
    !text(v.area) ||
    !text(v.title) ||
    !text(v.description) ||
    (v.status !== "open" && v.status !== "resolved") ||
    !text(v.created_at)
  ) {
    return null;
  }

  return {
    id: v.id,
    guildId: v.guild_id,
    guildName: optional(v.guild_name),
    userId: v.user_id,
    area: v.area,
    title: v.title,
    description: v.description,
    steps: optional(v.steps),
    appVersion: optional(v.app_version),
    status: v.status,
    createdAt: v.created_at,
    resolvedAt: optional(v.resolved_at),
    resolvedBy: optional(v.resolved_by),
  };
}

/** `null` for anything that does not have the expected shape. */
export function parseBugReports(value: unknown): BugReports | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const v = value as Record<string, unknown>;

  if (!count(v.open) || !count(v.resolved) || !Array.isArray(v.reports)) {
    return null;
  }

  const reports: BugReport[] = [];

  for (const item of v.reports as unknown[]) {
    const report = parseReport(item);

    if (!report) {
      return null;
    }

    reports.push(report);
  }

  return { open: v.open, resolved: v.resolved, reports };
}
