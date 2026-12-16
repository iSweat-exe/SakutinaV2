/** « 2 h 15 min », « 45 min », « 30 s » : a wait, rounded up so it never reads 0 while something is left. */
export function formatWait(ms: number): string {
  const seconds = Math.max(Math.ceil(ms / 1_000), 0);

  if (seconds < 60) return `${seconds} s`;

  const minutes = Math.ceil(seconds / 60);

  if (minutes < 60) return `${minutes} min`;

  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;

  return rest === 0 ? `${hours} h` : `${hours} h ${String(rest).padStart(2, "0")}`;
}

/** A growth time of a crop: « 15 min », « 2 h ». */
export function formatGrowth(ms: number): string {
  const minutes = Math.round(ms / 60_000);

  return minutes >= 60 ? `${minutes / 60} h` : `${minutes} min`;
}
