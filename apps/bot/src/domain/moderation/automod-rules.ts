export type AutomodRule = "spam" | "invites" | "links" | "caps" | "mentions" | "words";

export const AUTOMOD_RULES: readonly AutomodRule[] = ["spam", "invites", "links", "caps", "mentions", "words"];

/** "delete": the message only. "ladder": the message, and the offence counts towards the sanction ladder. */
export type AutomodAction = "delete" | "ladder";

export type RuleSettings = Readonly<{
  action: AutomodAction;
  /** Spam: messages in 5 s. Capital letters: percentage. Mass mentions: members. Unused (0) by the other rules. */
  threshold: number;
  exemptRoleIds: readonly string[];
  exemptChannelIds: readonly string[];
}>;

export type AutomodRules = Readonly<Record<AutomodRule, RuleSettings>>;

const rule = (action: AutomodAction, threshold = 0): RuleSettings => ({ action, threshold, exemptRoleIds: [], exemptChannelIds: [] });

export const DEFAULT_RULES: AutomodRules = {
  spam: rule("ladder", 5),
  invites: rule("delete"),
  links: rule("delete"),
  caps: rule("delete", 70),
  mentions: rule("ladder", 5),
  words: rule("delete"),
};

const ids = (value: unknown): readonly string[] => (Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : []);

/** Reads the stored per-rule settings; what is missing or malformed keeps its default. */
export function parseRules(value: unknown): AutomodRules {
  const stored = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};

  return Object.fromEntries(
    AUTOMOD_RULES.map((name) => {
      const fallback = DEFAULT_RULES[name];
      const entry = typeof stored[name] === "object" && stored[name] !== null ? (stored[name] as Record<string, unknown>) : {};
      const parsed: RuleSettings = {
        action: entry.action === "delete" || entry.action === "ladder" ? entry.action : fallback.action,
        threshold: typeof entry.threshold === "number" && Number.isInteger(entry.threshold) ? entry.threshold : fallback.threshold,
        exemptRoleIds: ids(entry.exempt_role_ids),
        exemptChannelIds: ids(entry.exempt_channel_ids),
      };

      return [name, parsed];
    }),
  ) as Record<AutomodRule, RuleSettings>;
}

/** The stored (snake_case) form, as the panel functions write it. */
export function rulesToJson(rules: AutomodRules): Record<string, unknown> {
  return Object.fromEntries(
    AUTOMOD_RULES.map((name) => [
      name,
      {
        action: rules[name].action,
        threshold: rules[name].threshold,
        exempt_role_ids: rules[name].exemptRoleIds,
        exempt_channel_ids: rules[name].exemptChannelIds,
      },
    ]),
  );
}
