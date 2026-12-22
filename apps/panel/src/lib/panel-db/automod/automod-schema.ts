/** Shape returned by `panel_automod` and the `panel_*_automod_*` writers, and its validation (no I/O). */
import { parseDirectory, type Directory } from "../tools/tools-schema";

export const RULE_KEYS = ["spam", "invites", "links", "caps", "mentions", "words"] as const;
export type RuleKey = (typeof RULE_KEYS)[number];
export type AutomodAction = "delete" | "ladder";
export type ScopeMode = "all" | "only" | "except";
export type StepAction = "warn" | "mute" | "ban";
export type Outcome = "deleted" | "warned" | "muted" | "banned";

export type Rule = Readonly<{
  enabled: boolean;
  action: AutomodAction;
  threshold: number | null;
  exemptRoleIds: readonly string[];
  exemptChannelIds: readonly string[];
  hits: number;
}>;

export type FilterInput = Readonly<{
  /** Null: a new filter. */
  id: number | null;
  name: string;
  pattern: string;
  channelMode: ScopeMode;
  channelIds: readonly string[];
  roleMode: ScopeMode;
  roleIds: readonly string[];
  action: AutomodAction;
  enabled: boolean;
}>;

export type Filter = FilterInput &
  Readonly<{
    id: number;
    /** Set by the bot when its engine cannot compile the pattern. */
    error: string | null;
    hits: number;
  }>;

export type Step = Readonly<{ at: number; action: StepAction; minutes: number | null }>;

export type RecentAction = Readonly<{
  memberId: string;
  name: string | null;
  avatar: string | null;
  rule: RuleKey | "filter";
  filterName: string | null;
  channelName: string | null;
  outcome: Outcome;
  minutes: number | null;
  createdAt: string;
}>;

export type AutomodPage = Directory &
  Readonly<{
    generatedAt: string;
    rules: Readonly<Record<RuleKey, Rule>>;
    filters: readonly Filter[];
    ladder: readonly Step[];
    windowHours: number;
    actions7d: number;
    checked7d: number;
    recent: readonly RecentAction[];
    exemptRoleIds: readonly string[];
    logChannelId: string | null;
  }>;

/** Limits enforced by the database; the forms use the same ones. */
export const FILTER_LIMITS = { name: 40, pattern: 500, count: 25, scope: 50 } as const;
export const LADDER_LIMITS = { steps: 10, at: 50, windows: [24, 168, 720] } as const;
export const THRESHOLDS: Readonly<Partial<Record<RuleKey, Readonly<{ min: number; max: number; step: number }>>>> = {
  spam: { min: 2, max: 15, step: 1 },
  caps: { min: 30, max: 100, step: 5 },
  mentions: { min: 2, max: 20, step: 1 },
};

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const isStrings = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === "string");
const isTextOrNull = (value: unknown): value is string | null => value === null || typeof value === "string";
const isCountOrNull = (value: unknown): value is number | null => value === null || isCount(value);
const oneOf = <T extends string>(value: unknown, allowed: readonly T[]): value is T => allowed.includes(value as T);

const ACTIONS = ["delete", "ladder"] as const;
const SCOPES = ["all", "only", "except"] as const;

function list<T>(value: unknown, row: (item: Json) => T | null): T[] | null {
  if (!Array.isArray(value)) return null;

  const rows = value.map((item: unknown) => (isObject(item) ? row(item) : null));

  return rows.every((item) => item !== null) ? (rows as T[]) : null;
}

const parseRule = (value: unknown): Rule | null =>
  isObject(value) &&
  typeof value.enabled === "boolean" &&
  oneOf(value.action, ACTIONS) &&
  isCountOrNull(value.threshold) &&
  isStrings(value.exempt_role_ids) &&
  isStrings(value.exempt_channel_ids) &&
  isCount(value.hits)
    ? {
        enabled: value.enabled,
        action: value.action,
        threshold: value.threshold,
        exemptRoleIds: value.exempt_role_ids,
        exemptChannelIds: value.exempt_channel_ids,
        hits: value.hits,
      }
    : null;

const parseFilter = (value: Json): Filter | null =>
  isCount(value.id) &&
  typeof value.name === "string" &&
  typeof value.pattern === "string" &&
  oneOf(value.channel_mode, SCOPES) &&
  isStrings(value.channel_ids) &&
  oneOf(value.role_mode, SCOPES) &&
  isStrings(value.role_ids) &&
  oneOf(value.action, ACTIONS) &&
  typeof value.enabled === "boolean" &&
  isTextOrNull(value.error) &&
  isCount(value.hits)
    ? {
        id: value.id,
        name: value.name,
        pattern: value.pattern,
        channelMode: value.channel_mode,
        channelIds: value.channel_ids,
        roleMode: value.role_mode,
        roleIds: value.role_ids,
        action: value.action,
        enabled: value.enabled,
        error: value.error,
        hits: value.hits,
      }
    : null;

const parseStep = (value: Json): Step | null =>
  isCount(value.at) && oneOf(value.action, ["warn", "mute", "ban"] as const) && isCountOrNull(value.minutes)
    ? { at: value.at, action: value.action, minutes: value.minutes }
    : null;

const parseRecent = (value: Json): RecentAction | null =>
  typeof value.member_id === "string" &&
  isTextOrNull(value.name) &&
  isTextOrNull(value.avatar) &&
  oneOf(value.rule, [...RULE_KEYS, "filter"] as const) &&
  isTextOrNull(value.filter_name) &&
  isTextOrNull(value.channel_name) &&
  oneOf(value.outcome, ["deleted", "warned", "muted", "banned"] as const) &&
  isCountOrNull(value.minutes) &&
  typeof value.created_at === "string"
    ? {
        memberId: value.member_id,
        name: value.name,
        avatar: value.avatar,
        rule: value.rule,
        filterName: value.filter_name,
        channelName: value.channel_name,
        outcome: value.outcome,
        minutes: value.minutes,
        createdAt: value.created_at,
      }
    : null;

export function parseAutomodPage(value: unknown): AutomodPage | null {
  if (!isObject(value) || !isObject(value.rules)) return null;

  const directory = parseDirectory(value);
  const rules = value.rules;
  const parsed = RULE_KEYS.map((key) => [key, parseRule(rules[key])] as const);
  const filters = list(value.filters, parseFilter);
  const ladder = list(value.ladder, parseStep);
  const recent = list(value.recent, parseRecent);

  if (
    !directory ||
    !parsed.every(([, rule]) => rule !== null) ||
    !filters ||
    !ladder ||
    !recent ||
    typeof value.generated_at !== "string" ||
    !isCount(value.window_hours) ||
    !isCount(value.actions_7d) ||
    !isCount(value.checked_7d) ||
    !isStrings(value.exempt_role_ids) ||
    !isTextOrNull(value.log_channel_id)
  )
    return null;

  return {
    ...directory,
    generatedAt: value.generated_at,
    rules: Object.fromEntries(parsed) as Record<RuleKey, Rule>,
    filters,
    ladder,
    windowHours: value.window_hours,
    actions7d: value.actions_7d,
    checked7d: value.checked_7d,
    recent,
    exemptRoleIds: value.exempt_role_ids,
    logChannelId: value.log_channel_id,
  };
}
