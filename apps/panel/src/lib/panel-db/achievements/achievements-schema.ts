/** Shapes returned by `panel_achievements`, `panel_my_achievements` and `panel_progress_features`, and their validation (no I/O). */

export type Achievement = Readonly<{
  id: string;
  /** `???` for a secret achievement the member has not unlocked yet. */
  name: string;
  description: string;
  /** Hidden (null) for such a secret achievement. */
  metric: string | null;
  threshold: number | null;
  xp: number;
  coins: number;
  secret: boolean;
  /** How many members of the server have it. */
  unlocked: number;
}>;

export type MemberAchievement = Achievement & Readonly<{ progress: number | null; unlockedAt: string | null }>;

export type AchievementBoard<T extends Achievement = Achievement> = Readonly<{ members: number; items: readonly T[] }>;

export type AnnounceChannel = Readonly<{ id: string; name: string; category: string | null }>;
export type ProgressFeatures = Readonly<{
  announceChannelId: string | null;
  questsEnabled: boolean;
  /** IANA time zone that decides when a day and a week start for quests. */
  timezone: string;
  /** Most money a finished community quest may add to the reserve per week, in basis points of the money supply. */
  communityMintBp: number;
  jobsEnabled: boolean;
  /** Hours a member must wait after choosing a job before choosing another. */
  jobSwitchHours: number;
  textChannels: readonly AnnounceChannel[];
}>;

export const COMMUNITY_MINT_BP = { min: 0, max: 200 } as const;
export const JOB_SWITCH_HOURS = { min: 0, max: 720 } as const;

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const countOrNull = (value: unknown): number | null | undefined => (value === null ? null : isCount(value) ? value : undefined);
const textOrNull = (value: unknown): string | null | undefined => (value === null ? null : typeof value === "string" ? value : undefined);

function parseItem(row: unknown, member: boolean): MemberAchievement | null {
  if (!isObject(row) || typeof row.id !== "string" || typeof row.name !== "string" || typeof row.description !== "string") return null;

  const metric = textOrNull(row.metric);
  const threshold = countOrNull(row.threshold);
  const progress = member ? countOrNull(row.progress) : null;
  const unlockedAt = member ? textOrNull(row.unlocked_at) : null;

  if (
    metric === undefined ||
    threshold === undefined ||
    progress === undefined ||
    unlockedAt === undefined ||
    !isCount(row.xp) ||
    !isCount(row.coins) ||
    typeof row.secret !== "boolean" ||
    !isCount(row.unlocked)
  ) {
    return null;
  }

  return {
    id: row.id,
    name: row.name,
    description: row.description,
    metric,
    threshold,
    xp: row.xp,
    coins: row.coins,
    secret: row.secret,
    unlocked: row.unlocked,
    progress,
    unlockedAt,
  };
}

function parseBoard(value: unknown, member: boolean): AchievementBoard<MemberAchievement> | null {
  if (!isObject(value) || !isCount(value.members) || !Array.isArray(value.items)) return null;

  const items: MemberAchievement[] = [];

  for (const row of value.items) {
    const item = parseItem(row, member);

    if (!item) return null;

    items.push(item);
  }

  return { members: value.members, items };
}

/** Validates the JSON of `panel_achievements` (the administrator's list); `null` for any other shape. */
export const parseAchievementBoard = (value: unknown): AchievementBoard<MemberAchievement> | null => parseBoard(value, false);

/** Validates the JSON of `panel_my_achievements` (a member's own view); `null` for any other shape. */
export const parseMyAchievements = (value: unknown): AchievementBoard<MemberAchievement> | null => parseBoard(value, true);

/** Validates the JSON of `panel_progress_features` (and `panel_set_progress_features`); `null` for any other shape. */
export function parseProgressFeatures(value: unknown): ProgressFeatures | null {
  if (!isObject(value) || !Array.isArray(value.text_channels)) return null;

  const announce = textOrNull(value.announce_channel_id);
  const bp = value.community_mint_bp;
  const hours = value.job_switch_hours;

  if (
    announce === undefined ||
    typeof value.quests_enabled !== "boolean" ||
    typeof value.timezone !== "string" ||
    !isCount(bp) ||
    bp < COMMUNITY_MINT_BP.min ||
    bp > COMMUNITY_MINT_BP.max ||
    typeof value.jobs_enabled !== "boolean" ||
    !isCount(hours) ||
    hours > JOB_SWITCH_HOURS.max
  ) {
    return null;
  }

  const textChannels: AnnounceChannel[] = [];

  for (const row of value.text_channels) {
    if (!isObject(row) || typeof row.id !== "string" || typeof row.name !== "string") return null;

    const category = textOrNull(row.category);

    if (category === undefined) return null;

    textChannels.push({ id: row.id, name: row.name, category });
  }

  return {
    announceChannelId: announce,
    questsEnabled: value.quests_enabled,
    timezone: value.timezone,
    communityMintBp: bp,
    jobsEnabled: value.jobs_enabled,
    jobSwitchHours: hours,
    textChannels,
  };
}

/** Share of the server's members that have an achievement, in percent with one decimal. */
export const acquisitionPercent = (unlocked: number, members: number): number =>
  members > 0 ? Math.round((Math.min(unlocked, members) / members) * 1000) / 10 : 0;
