export const MIN_ROLE_DURATION_SECONDS = 60;
export const MAX_ROLE_DURATION_SECONDS = 365 * 86_400;

const units: Readonly<Record<string, number>> = { m: 60, min: 60, h: 3_600, d: 86_400, j: 86_400 };

/** « 30m », « 2h », « 7d » (ou « 7j ») en secondes ; sans unité, des minutes. `null` hors bornes ou illisible. */
export function parseRoleDuration(input: string): number | null {
  const match = /^\s*(\d{1,6})\s*([a-zA-Z]*)\s*$/.exec(input);
  const factor = match ? units[(match[2] ?? "").toLowerCase() || "m"] : undefined;

  if (!match || factor === undefined) {
    return null;
  }

  const seconds = Number(match[1]) * factor;

  return seconds >= MIN_ROLE_DURATION_SECONDS && seconds <= MAX_ROLE_DURATION_SECONDS ? seconds : null;
}

const FIRST_RETRY_MS = 60_000;
const MAX_RETRY_MS = 6 * 3_600_000;

/** Wait before the n-th new attempt at removing an expired role: 1 min, 2, 4… up to 6 h. */
export function retryDelayMs(attempts: number): number {
  return Math.min(MAX_RETRY_MS, FIRST_RETRY_MS * 2 ** Math.max(0, Math.min(attempts, 20) - 1));
}

/** A role that could not be removed for this long after its end is given up on (bot gone, role moved above it for good). */
export const ABANDON_GRANT_AFTER_MS = 30 * 86_400_000;

/** Finished mass operations are only kept to be looked at. */
export const ROLE_JOB_RETENTION_DAYS = 7;
