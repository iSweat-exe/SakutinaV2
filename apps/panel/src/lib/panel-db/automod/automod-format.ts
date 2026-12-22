/** Texts and lists of the Auto-Mod page (no I/O). */
import type { Filter, FilterInput, RecentAction, RuleKey, ScopeMode, Step } from "./automod-schema";

export const RULES: ReadonlyArray<
  Readonly<{
    key: RuleKey;
    name: string;
    description: string;
    icon: "bolt" | "enter" | "flag" | "up" | "hash" | "shield";
    trigger?: Readonly<{ label: string; help: string; unit: string }>;
  }>
> = [
  {
    key: "spam",
    name: "Spam",
    description: "Too many messages in a short time",
    icon: "bolt",
    trigger: { label: "Trigger after", help: "Messages sent within 5 seconds.", unit: "messages" },
  },
  { key: "invites", name: "Invite links", description: "Invites to other servers", icon: "enter" },
  { key: "links", name: "Links", description: "Any link posted in chat", icon: "flag" },
  {
    key: "caps",
    name: "Capital letters",
    description: "Messages written mostly in capitals",
    icon: "up",
    trigger: { label: "Trigger above", help: "Share of capital letters in a message.", unit: "%" },
  },
  {
    key: "mentions",
    name: "Mass mentions",
    description: "Many members tagged at once",
    icon: "hash",
    trigger: { label: "Trigger above", help: "Mentions in a single message.", unit: "mentions" },
  },
  { key: "words", name: "Blocked words", description: "Words your server does not allow", icon: "shield" },
];

export const ACTION_OPTIONS = [
  { value: "delete", label: "Delete only" },
  { value: "ladder", label: "Delete and follow the ladder" },
] as const;

export const WINDOW_OPTIONS = [
  { value: "24", label: "Over 24 hours" },
  { value: "168", label: "Over 7 days" },
  { value: "720", label: "Over 30 days" },
] as const;

export const STEP_OPTIONS = [
  { value: "warn", label: "Warn" },
  { value: "mute", label: "Mute" },
  { value: "ban", label: "Ban" },
] as const;

const MUTE_MINUTES = [10, 60, 1_440, 10_080, 40_320];
const BAN_MINUTES = [1_440, 10_080, 43_200, null];
const DEFAULT_MINUTES = { warn: null, mute: 60, ban: 10_080 } as const;

/** "10 min", "1 hour", "24 hours", "7 days". */
export function durationText(minutes: number): string {
  const plural = (count: number, unit: string) => `${count} ${unit}${count === 1 ? "" : "s"}`;

  if (minutes > 1_440 && minutes % 1_440 === 0) return plural(minutes / 1_440, "day");
  if (minutes >= 60 && minutes % 60 === 0) return plural(minutes / 60, "hour");

  return `${minutes} min`;
}

/** The durations offered for a step, plus its own when it was set elsewhere (the mute length of the Moderation page). */
export function stepDurations(step: Step): ReadonlyArray<Readonly<{ value: string; label: string }>> {
  const offered = step.action === "ban" ? BAN_MINUTES : MUTE_MINUTES;
  const all = offered.includes(step.minutes) ? offered : [...offered, step.minutes].sort((a, b) => (a ?? Infinity) - (b ?? Infinity));

  return all.map((minutes) =>
    minutes === null ? { value: "perm", label: "Permanent" } : { value: String(minutes), label: `For ${durationText(minutes)}` },
  );
}

export const stepWithAction = (step: Step, action: Step["action"]): Step => ({ at: step.at, action, minutes: DEFAULT_MINUTES[action] });

export const hitsText = (hits: number) => `${hits} ${hits === 1 ? "hit" : "hits"}`;

/** "All channels", "Only #memes", "All channels except #media". */
export function scopeText(mode: ScopeMode, ids: readonly string[], all: "channels" | "roles", name: (id: string) => string | null): string {
  const names = ids.map(name).filter((item): item is string => item !== null);

  if (mode === "all" || names.length === 0) return `All ${all}`;

  return `${mode === "only" ? "Only " : `All ${all} except `}${names.join(", ")}`;
}

export function recentText(action: RecentAction): string {
  const lasted = action.minutes === null ? "" : ` for ${durationText(action.minutes)}`;
  const what =
    action.outcome === "muted"
      ? `Timed out${lasted}`
      : action.outcome === "banned"
        ? `Banned${lasted}`
        : action.outcome === "warned"
          ? "Warned"
          : "Deleted a message";

  return action.channelName === null ? what : `${what} · #${action.channelName}`;
}

export const ruleName = (action: RecentAction): string =>
  action.rule === "filter" ? (action.filterName ?? "Custom filter") : RULES.find((rule) => rule.key === action.rule)!.name;

/** "4 min", "3 h", "2 d". */
export function agoText(createdAt: string, now: number): string {
  const minutes = Math.max(1, Math.floor((now - Date.parse(createdAt)) / 60_000));

  if (minutes < 60) return `${minutes} min`;
  if (minutes < 1_440) return `${Math.floor(minutes / 60)} h`;

  return `${Math.floor(minutes / 1_440)} d`;
}

/** One character 10 times in a row: the engine has no backreference, so each character is written out. */
const STRETCHED = [..."abcdefghijklmnopqrstuvwxyz0123456789", "!", "\\?", "\\.", "-", "_"].map((char) => `${char}{10}`).join("|");

export const TEMPLATES: ReadonlyArray<Readonly<{ name: string; description: string; pattern: string; sample: string }>> = [
  {
    name: "Fake Nitro offers",
    description: "“Free Nitro” bait messages.",
    pattern: "(free|gratis)\\s*(discord\\s*)?nitro",
    sample: "free nitro for everyone",
  },
  {
    name: "Look-alike domains",
    description: "Misspelled Discord and Steam addresses.",
    pattern: "(dlscord|discorcl|steamcommunlty|steancommunity)\\.[a-z]{2,}",
    sample: "claim it on dlscord.gift",
  },
  {
    name: "IP grabbers",
    description: "Links that log who clicks them.",
    pattern: "(grabify\\.link|iplogger\\.(org|com)|blasze\\.tk)",
    sample: "look https://grabify.link/abc",
  },
  {
    name: "Phone numbers",
    description: "Numbers with a country code.",
    pattern: "\\+\\d{1,3}([\\s.-]?\\d){8,11}",
    sample: "call me +33 6 12 34 56 78",
  },
  {
    name: "Email addresses",
    description: "Personal addresses posted in chat.",
    pattern: "[\\w.+-]+@[\\w-]+\\.[a-z]{2,}",
    sample: "write to name@example.com",
  },
  { name: "Stretched text", description: "One character repeated 10 times or more.", pattern: STRETCHED, sample: "noooooooooooo" },
];

export const NEW_FILTER: FilterInput = {
  id: null,
  name: "",
  pattern: "",
  channelMode: "all",
  channelIds: [],
  roleMode: "all",
  roleIds: [],
  action: "ladder",
  enabled: true,
};

export const filterInput = (filter: Filter): FilterInput => ({
  id: filter.id,
  name: filter.name,
  pattern: filter.pattern,
  channelMode: filter.channelMode,
  channelIds: filter.channelIds,
  roleMode: filter.roleMode,
  roleIds: filter.roleIds,
  action: filter.action,
  enabled: filter.enabled,
});

const INVALID = "This pattern is not valid. Check brackets and escapes.";

/**
 * Why a pattern cannot be used, judged in the browser: it must be readable here (to try it on a message) and must not use
 * what the bot's linear-time engine refuses. The bot has the last word (`Filter.error`).
 */
export function patternError(pattern: string): string | null {
  if (/\(\?<?[=!]/.test(pattern) || /(?<!\\)(?:\\\\)*\\(?:[1-9]|k<)/.test(pattern)) {
    return "Look-arounds and backreferences are not supported.";
  }

  try {
    new RegExp(pattern, "i");
  } catch {
    return INVALID;
  }

  return null;
}
