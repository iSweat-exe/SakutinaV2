/** Shape returned by `panel_progress` (and `panel_set_progress`), and its validation (no I/O). */

/** The limits the database enforces; the form uses the same ones. */
export const PROGRESS_LIMITS = {
  messageXp: { min: 0, max: 50 },
  messageCooldownSeconds: { min: 10, max: 3600 },
  voiceXp: { min: 0, max: 50 },
  reactionXp: { min: 0, max: 20 },
  decayPercent: { min: 0, max: 30 },
  dailyXpCap: { min: 0, max: 100000 },
  levelRewardBp: { min: 0, max: 100 },
  levelRewardMin: { min: 0, max: 1000000 },
  levelRewardMax: { min: 0, max: 1000000000 },
  rewardBudgetPermille: { min: 1, max: 200 },
} as const;

export type ProgressSettings = Readonly<{
  enabled: boolean;
  /** XP of a message, at most once per cooldown. */
  messageXp: number;
  messageCooldownSeconds: number;
  /** XP per minute spent in voice (not alone, not deafened). */
  voiceXp: number;
  reactionXp: number;
  /** Each gain of the day from one source is worth this much less than the one before. */
  decayPercent: number;
  /** Most automatic XP a member earns per day (0 = no cap). */
  dailyXpCap: number;
  /** A new level pays this many basis points (1/100 %) of the reserve… */
  levelRewardBp: number;
  /** …between these two amounts. */
  levelRewardMin: number;
  levelRewardMax: number;
  /** Share of the reserve (per mille) all progression rewards may use each day. */
  rewardBudgetPermille: number;
  announceLevelUp: boolean;
}>;

export type TopMember = Readonly<{ memberId: string; name: string | null; avatar: string | null; xp: number; level: number }>;

export type Progress = Readonly<
  ProgressSettings & {
    reserve: number;
    /** Today's reward budget, once the first reward of the day has fixed it. */
    budgetToday: number | null;
    paidToday: number;
    xpMembers: number;
    top: readonly TopMember[];
  }
>;

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const inRange = (value: unknown, limit: Readonly<{ min: number; max: number }>): value is number =>
  isCount(value) && value >= limit.min && value <= limit.max;
const textOrNull = (value: unknown): string | null | undefined => (value === null ? null : typeof value === "string" ? value : undefined);

function parseTop(value: unknown): TopMember[] | null {
  if (!Array.isArray(value)) return null;

  const top: TopMember[] = [];

  for (const row of value) {
    if (!isObject(row) || typeof row.member_id !== "string" || !isCount(row.xp) || !isCount(row.level)) return null;

    const name = textOrNull(row.name);
    const avatar = textOrNull(row.avatar);

    if (name === undefined || avatar === undefined) return null;

    top.push({ memberId: row.member_id, name, avatar, xp: row.xp, level: row.level });
  }

  return top;
}

/** Validates the JSON of `panel_progress`; `null` for any other shape. */
export function parseProgress(value: unknown): Progress | null {
  if (!isObject(value)) return null;

  const top = parseTop(value.top);
  const budget = value.budget_today === null ? null : isCount(value.budget_today) ? value.budget_today : undefined;

  if (
    !top ||
    budget === undefined ||
    typeof value.enabled !== "boolean" ||
    typeof value.announce_level_up !== "boolean" ||
    !inRange(value.message_xp, PROGRESS_LIMITS.messageXp) ||
    !inRange(value.message_cooldown_seconds, PROGRESS_LIMITS.messageCooldownSeconds) ||
    !inRange(value.voice_xp, PROGRESS_LIMITS.voiceXp) ||
    !inRange(value.reaction_xp, PROGRESS_LIMITS.reactionXp) ||
    !inRange(value.decay_percent, PROGRESS_LIMITS.decayPercent) ||
    !inRange(value.daily_xp_cap, PROGRESS_LIMITS.dailyXpCap) ||
    !inRange(value.level_reward_bp, PROGRESS_LIMITS.levelRewardBp) ||
    !inRange(value.level_reward_min, PROGRESS_LIMITS.levelRewardMin) ||
    !inRange(value.level_reward_max, PROGRESS_LIMITS.levelRewardMax) ||
    !inRange(value.reward_budget_permille, PROGRESS_LIMITS.rewardBudgetPermille) ||
    !isCount(value.reserve) ||
    !isCount(value.paid_today) ||
    !isCount(value.xp_members)
  ) {
    return null;
  }

  return {
    enabled: value.enabled,
    messageXp: value.message_xp,
    messageCooldownSeconds: value.message_cooldown_seconds,
    voiceXp: value.voice_xp,
    reactionXp: value.reaction_xp,
    decayPercent: value.decay_percent,
    dailyXpCap: value.daily_xp_cap,
    levelRewardBp: value.level_reward_bp,
    levelRewardMin: value.level_reward_min,
    levelRewardMax: value.level_reward_max,
    rewardBudgetPermille: value.reward_budget_permille,
    announceLevelUp: value.announce_level_up,
    reserve: value.reserve,
    budgetToday: budget,
    paidToday: value.paid_today,
    xpMembers: value.xp_members,
    top,
  };
}

/** What a level pays today for a reserve: the share, clamped to the minimum and maximum, never more than the reserve. */
export function levelRewardFor(
  reserve: number,
  settings: Pick<ProgressSettings, "levelRewardBp" | "levelRewardMin" | "levelRewardMax">,
): number {
  if (reserve <= 0 || settings.levelRewardBp <= 0) return 0;

  return Math.min(
    Math.max(Math.floor((reserve * settings.levelRewardBp) / 10_000), settings.levelRewardMin),
    settings.levelRewardMax,
    reserve,
  );
}
