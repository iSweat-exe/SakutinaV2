/** Shapes returned by `panel_jobs` and `panel_my_jobs`, and their validation (no I/O). */

export type JobLevel = Readonly<{ level: number; target: number; xp: number; coins: number }>;

export type Job = Readonly<{
  id: string;
  name: string;
  description: string;
  /** What the challenges count (messages, voice_minutes, work, …). */
  metric: string;
  /** The 20 challenges, each with its goal and what it pays. */
  levels: readonly JobLevel[];
}>;

export type JobStats = Job & Readonly<{ active: number; masters: number; averageLevel: number }>;
export type MyJob = Job & Readonly<{ level: number; progress: number }>;

export type MyJobs = Readonly<{ enabled: boolean; active: string | null; canSwitchAt: string | null; items: readonly MyJob[] }>;

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

function parseJob(row: unknown): Job | null {
  if (
    !isObject(row) ||
    typeof row.id !== "string" ||
    typeof row.name !== "string" ||
    typeof row.description !== "string" ||
    typeof row.metric !== "string" ||
    !Array.isArray(row.levels)
  )
    return null;

  const levels: JobLevel[] = [];

  for (const level of row.levels) {
    if (!isObject(level) || !isCount(level.level) || !isCount(level.target) || !isCount(level.xp) || !isCount(level.coins)) return null;

    levels.push({ level: level.level, target: level.target, xp: level.xp, coins: level.coins });
  }

  return { id: row.id, name: row.name, description: row.description, metric: row.metric, levels };
}

/** Validates the JSON of `panel_jobs`; `null` for any other shape. */
export function parseJobs(value: unknown): readonly JobStats[] | null {
  if (!isObject(value) || !Array.isArray(value.items)) return null;

  const jobs: JobStats[] = [];

  for (const row of value.items) {
    const job = parseJob(row);

    if (
      !job ||
      !isObject(row) ||
      !isCount(row.active) ||
      !isCount(row.masters) ||
      typeof row.average_level !== "number" ||
      !Number.isFinite(row.average_level) ||
      row.average_level < 0
    )
      return null;

    jobs.push({ ...job, active: row.active, masters: row.masters, averageLevel: row.average_level });
  }

  return jobs;
}

/** Validates the JSON of `panel_my_jobs`; `null` for any other shape. */
export function parseMyJobs(value: unknown): MyJobs | null {
  if (!isObject(value) || typeof value.enabled !== "boolean" || !Array.isArray(value.items)) return null;

  const active = value.active === null || value.active === undefined ? null : typeof value.active === "string" ? value.active : undefined;
  const canSwitchAt =
    value.can_switch_at === null || value.can_switch_at === undefined
      ? null
      : typeof value.can_switch_at === "string"
        ? value.can_switch_at
        : undefined;

  if (active === undefined || canSwitchAt === undefined) return null;

  const items: MyJob[] = [];

  for (const row of value.items) {
    const job = parseJob(row);

    if (!job || !isObject(row) || !isCount(row.level) || row.level > 20 || !isCount(row.progress)) return null;

    items.push({ ...job, level: row.level, progress: row.progress });
  }

  return { enabled: value.enabled, active, canSwitchAt, items };
}
