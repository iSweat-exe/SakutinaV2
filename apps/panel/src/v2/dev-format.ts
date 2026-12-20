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

/**
 * X-axis labels for a daily series: "12/20" up to two weeks, then only the day of the month ("20"), then one in four, so
 * they never touch. The tooltip of each column still names its day in full.
 */
export function dayAxis(days: ReadonlyArray<string>): string[] {
  return days.map((day, index) => {
    if (days.length <= 14) return day.slice(5).replace("-", "/");
    if (days.length <= 31) return String(Number(day.slice(8)));
    return index % 4 === 0 ? String(Number(day.slice(8))) : "";
  });
}
