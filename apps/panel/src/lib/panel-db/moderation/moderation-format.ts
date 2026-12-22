/** The wording of the Moderation page (no I/O): durations, deadlines and the line under each name. */
import type { ActiveSanction, ScheduledSanction } from "./moderation-schema";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WARNING_DAY_MS = DAY;

const plural = (count: number, unit: string) => `${count} ${unit}${count === 1 ? "" : "s"}`;

/** The duration as the form names it: "10 min", "1 hour", "24 hours", "7 days", "Permanent". */
export function durationLabel(seconds: number | null): string {
  if (seconds === null) return "Permanent";
  if (seconds < 3_600) return `${Math.max(1, Math.round(seconds / 60))} min`;
  if (seconds < 2 * 86_400) return plural(Math.round(seconds / 3_600), "hour");

  return plural(Math.round(seconds / 86_400), "day");
}

/** How long the mute length input lasts: "1 hour", "3 days", "90 minutes". */
export function muteLength(minutes: number): string {
  if (minutes >= 1_440 && minutes % 1_440 === 0) return plural(minutes / 1_440, "day");
  if (minutes >= 60 && minutes % 60 === 0) return plural(minutes / 60, "hour");

  return plural(minutes, "minute");
}

/** "46 min", "1 h", "6 d": whole units, never less than a minute. */
export function shortSpan(ms: number): string {
  if (ms >= DAY) return `${Math.round(ms / DAY)} d`;
  if (ms >= HOUR) return `${Math.floor(ms / HOUR)} h`;

  return `${Math.max(1, Math.round(ms / MINUTE))} min`;
}

export function activeWhen(sanction: ActiveSanction, now: number): string {
  if (sanction.endsAt === null) return "permanent";

  const left = Date.parse(sanction.endsAt) - now;

  if (sanction.kind === "warn") return `expires in ${shortSpan(Math.max(left, WARNING_DAY_MS))}`;

  return left <= 0 ? "lifting now" : `ends in ${shortSpan(left)}`;
}

/** "Mute · 60 min · spam · by Sakutina (auto-mod)". */
export function activeWhat(sanction: ActiveSanction): string {
  const by = sanction.by === "Sakutina" ? "Sakutina (auto-mod)" : sanction.by;
  const length = sanction.endsAt === null ? null : Date.parse(sanction.endsAt) - Date.parse(sanction.createdAt);
  const kind = sanction.kind === "warn" ? "Warn" : sanction.kind === "mute" ? "Mute" : "Ban";
  const duration =
    length === null || sanction.kind === "warn"
      ? null
      : sanction.kind === "mute" && length < DAY
        ? `${Math.max(1, Math.round(length / MINUTE))} min`
        : durationLabel(Math.round(length / 1_000));
  const reason = sanction.reason && sanction.reason !== "—" ? sanction.reason : null;

  return [kind, duration, reason, `by ${by}`].filter(Boolean).join(" · ");
}

const dayNumber = (time: number) => Math.floor(time / DAY);

export const shortDate = (time: number) => new Date(time).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** "Today", "Tomorrow" or "Dec 24", on the UTC calendar. */
export function dayLabel(time: number, now: number): string {
  const ahead = dayNumber(time) - dayNumber(now);

  return ahead === 0 ? "Today" : ahead === 1 ? "Tomorrow" : shortDate(time);
}

const SCHEDULE_ERRORS: Record<string, string> = {
  expired: "the planned end had passed",
  "bot-left": "the bot is no longer on the server",
  requester: "whoever asked no longer has the rights",
  "not-member": "the member is not on the server",
  discord: "Discord refused",
  unreachable: "Discord could not be reached",
  self: "you cannot sanction yourself",
  bot: "the bot cannot sanction itself",
  owner: "the server owner cannot be sanctioned",
  role: "their role is as high as yours",
  position: "their Discord role is as high as yours",
  "bot-position": "the bot's role is too low",
};

export function scheduledWhat(sanction: ScheduledSanction): string {
  const length = sanction.endsAt === null ? null : Math.round((Date.parse(sanction.endsAt) - Date.parse(sanction.startsAt)) / 1_000);
  const line = `${sanction.kind === "ban" ? "Ban" : "Mute"} · ${durationLabel(length)} · ${sanction.reason}`;

  return sanction.status === "pending" ? line : `${line} · ${SCHEDULE_ERRORS[sanction.error ?? ""] ?? "it could not be applied"}`;
}

/** "starts Tomorrow, 20:00 UTC"; what happened instead once it is past. */
export function scheduledWhen(sanction: ScheduledSanction, now: number): string {
  if (sanction.status === "failed") return "failed";
  if (sanction.status === "skipped") return "skipped";

  const start = Date.parse(sanction.startsAt);

  if (start <= now) return "waiting for the bot";

  const time = new Date(start).toISOString().slice(11, 16);

  return `starts ${dayLabel(start, now)}, ${time} UTC`;
}
