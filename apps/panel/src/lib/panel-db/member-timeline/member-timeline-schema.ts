/** Shape returned by `panel_member_timeline`, and its validation (no I/O). */

export const TIMELINE_CATEGORIES = ["economy", "xp", "progress", "moderation"] as const;
export type TimelineCategory = (typeof TIMELINE_CATEGORIES)[number];

export const TIMELINE_PAGE = 50;

export type TimelineEntry = Readonly<{
  /** ISO instant. */
  at: string;
  category: TimelineCategory;
  /** What happened, as the bot recorded it: `work`, `pay:to:<id>`, `casino:slots:win`, `level_up:3`, `xp:message`, `moderation.warn`… */
  action: string;
  /** Coins gained (positive) or lost (negative); `null` when the entry moves no coins. */
  coins: number | null;
  xp: number | null;
  counterpartId: string | null;
  counterpartName: string | null;
  detail: Readonly<Record<string, unknown>>;
}>;

export type MemberTimeline = Readonly<{
  memberId: string;
  memberName: string | null;
  memberAvatar: string | null;
  entries: readonly TimelineEntry[];
  hasMore: boolean;
}>;

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const textOrNull = (value: unknown): string | null | undefined => (value === null ? null : typeof value === "string" ? value : undefined);
const numberOrNull = (value: unknown): number | null | undefined =>
  value === null ? null : typeof value === "number" && Number.isFinite(value) ? value : undefined;
const isCategory = (value: unknown): value is TimelineCategory => (TIMELINE_CATEGORIES as readonly unknown[]).includes(value);

function parseEntry(value: unknown): TimelineEntry | null {
  if (
    !isObject(value) ||
    typeof value.at !== "string" ||
    Number.isNaN(Date.parse(value.at)) ||
    !isCategory(value.category) ||
    typeof value.action !== "string" ||
    !isObject(value.detail)
  ) {
    return null;
  }

  const coins = numberOrNull(value.coins);
  const xp = numberOrNull(value.xp);
  const counterpartId = textOrNull(value.counterpart_id);
  const counterpartName = textOrNull(value.counterpart_name);

  if (coins === undefined || xp === undefined || counterpartId === undefined || counterpartName === undefined) return null;

  return { at: value.at, category: value.category, action: value.action, coins, xp, counterpartId, counterpartName, detail: value.detail };
}

/** Validates the JSON of `panel_member_timeline`; `null` for any other shape. */
export function parseMemberTimeline(value: unknown): MemberTimeline | null {
  if (!isObject(value) || typeof value.member_id !== "string" || typeof value.has_more !== "boolean" || !Array.isArray(value.entries))
    return null;

  const name = textOrNull(value.member_name);
  const avatar = textOrNull(value.member_avatar);
  const entries = value.entries.map(parseEntry);

  if (name === undefined || avatar === undefined || entries.some((entry) => entry === null)) return null;

  return {
    memberId: value.member_id,
    memberName: name,
    memberAvatar: avatar,
    entries: entries as TimelineEntry[],
    hasMore: value.has_more,
  };
}

/** The entry in words: what the member did, with the counterpart when there is one. */
export function describeEntry(entry: TimelineEntry): string {
  const who = entry.counterpartName ?? entry.counterpartId;
  const [head, second, third] = entry.action.split(":");

  switch (entry.category) {
    case "economy":
      if (head === "pay") return second === "to" ? `Paid ${who ?? "a member"}` : `Received a payment from ${who ?? "a member"}`;
      if (head === "casino") return `Casino: ${second ?? "game"}${third ? ` (${third})` : ""}`;
      if (head === "market") return `Market: ${[second, third].filter(Boolean).join(" ")}`.trim();
      if (head === "shop") return `Shop: ${second ?? ""} ${third ?? ""}`.trim();
      if (head === "level" || head === "achievement" || head === "quest" || head === "job" || head === "community")
        return `Reward: ${entry.action}`;
      return ECONOMY_LABELS[head ?? ""] ?? entry.action;
    case "xp":
      return `XP from ${second ?? "activity"}${typeof entry.detail.gains === "number" ? ` (${entry.detail.gains} ${entry.detail.gains === 1 ? "gain" : "gains"})` : ""}`;
    case "progress":
      return PROGRESS_LABELS[head ?? ""]?.(second) ?? entry.action;
    case "moderation":
      return `${entry.action.replace(/^moderation\./, "").replace(/\./g, " ")}${who ? (entry.detail.role === "target" ? ` by ${who}` : ` on ${who}`) : ""}`;
  }
}

const ECONOMY_LABELS: Readonly<Record<string, string>> = {
  work: "Worked",
  daily: "Claimed the daily reward",
  deposit: "Deposited in the bank",
  withdraw: "Withdrew from the bank",
  interest: "Bank interest",
  event: "Won a random event",
  starting: "Starting balance",
  tax: "Tax",
};

const PROGRESS_LABELS: Readonly<Record<string, (ref: string | undefined) => string>> = {
  level_up: (ref) => `Reached level ${ref ?? "?"}`,
  achievement: (ref) => `Unlocked achievement ${ref ?? ""}`.trim(),
  quest: (ref) => `Completed quest ${ref ?? ""}`.trim(),
  job_level: (ref) => `Finished a job level (${ref ?? "?"})`,
  community_quest: (ref) => `Community quest done (${ref ?? ""})`.trim(),
};
