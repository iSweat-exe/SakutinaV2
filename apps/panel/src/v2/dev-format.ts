/** "2026-12-12 10:03 UTC", or "—". */
export function utc(value: string | null): string {
  const date = value ? new Date(value) : null;

  return date && !Number.isNaN(date.getTime()) ? `${date.toISOString().slice(0, 16).replace("T", " ")} UTC` : "—";
}

/** "19:10 UTC" from a timestamp in ms. */
export const clockUtc = (ms: number): string => `${new Date(ms).toISOString().slice(11, 16)} UTC`;

export function megabytes(bytes: number): string {
  return `${(bytes / 1_048_576).toLocaleString("en-US", { maximumFractionDigits: bytes < 10_485_760 ? 2 : 1 })} MB`;
}

/** "Dec 7" under each bar, thinned to one in two or in four on long windows so the labels do not collide. */
export function dayAxis(days: ReadonlyArray<string>): string[] {
  const step = days.length <= 14 ? 1 : days.length <= 31 ? 2 : 4;

  return days.map((day, index) =>
    (days.length - 1 - index) % step === 0
      ? new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })
      : "",
  );
}
