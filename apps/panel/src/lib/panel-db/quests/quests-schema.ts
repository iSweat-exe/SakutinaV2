/** Shapes returned by `panel_quests` and `panel_my_quests`, and their validation (no I/O). */

export type CommunityQuest = Readonly<{
  questId: string;
  name: string | null;
  description: string | null;
  metric: string | null;
  goal: number;
  progress: number;
  /** Set once the community reached the goal. */
  doneAt: string | null;
  /** Money that entered the reserve when it was done. */
  minted: number;
  contributors: number;
}>;

export type PastCommunityQuest = Readonly<{
  weekStart: string;
  questId: string;
  name: string | null;
  goal: number;
  progress: number;
  doneAt: string | null;
  minted: number;
}>;

export type Quests = Readonly<{
  weekStart: string;
  moneySupply: number;
  /** Most money community quests may create per rolling week: the basis points of the money supply. */
  weeklyCap: number;
  minted7d: number;
  current: CommunityQuest | null;
  history: readonly PastCommunityQuest[];
}>;

export type MyQuest = Readonly<{
  questId: string;
  period: "daily" | "weekly";
  name: string | null;
  description: string | null;
  goal: number;
  progress: number;
  doneAt: string | null;
  xp: number;
  coins: number;
}>;

export type MyQuests = Readonly<{
  enabled: boolean;
  items: readonly MyQuest[];
  community: Readonly<{
    questId: string;
    name: string | null;
    description: string | null;
    goal: number;
    progress: number;
    doneAt: string | null;
    mine: number;
  }> | null;
}>;

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const textOrNull = (value: unknown): string | null | undefined =>
  value === null || value === undefined ? null : typeof value === "string" ? value : undefined;

function parseCurrent(value: unknown): CommunityQuest | null | undefined {
  if (value === null) return null;
  if (
    !isObject(value) ||
    typeof value.quest_id !== "string" ||
    !isCount(value.goal) ||
    !isCount(value.progress) ||
    !isCount(value.minted) ||
    !isCount(value.contributors)
  )
    return undefined;

  const name = textOrNull(value.name);
  const description = textOrNull(value.description);
  const metric = textOrNull(value.metric);
  const doneAt = textOrNull(value.done_at);

  if (name === undefined || description === undefined || metric === undefined || doneAt === undefined) return undefined;

  return {
    questId: value.quest_id,
    name,
    description,
    metric,
    goal: value.goal,
    progress: value.progress,
    doneAt,
    minted: value.minted,
    contributors: value.contributors,
  };
}

/** Validates the JSON of `panel_quests`; `null` for any other shape. */
export function parseQuests(value: unknown): Quests | null {
  if (
    !isObject(value) ||
    typeof value.week_start !== "string" ||
    !isCount(value.money_supply) ||
    !isCount(value.weekly_cap) ||
    !isCount(value.minted_7d) ||
    !Array.isArray(value.history)
  )
    return null;

  const current = parseCurrent(value.current);

  if (current === undefined) return null;

  const history: PastCommunityQuest[] = [];

  for (const row of value.history) {
    if (
      !isObject(row) ||
      typeof row.week_start !== "string" ||
      typeof row.quest_id !== "string" ||
      !isCount(row.goal) ||
      !isCount(row.progress) ||
      !isCount(row.minted)
    )
      return null;

    const name = textOrNull(row.name);
    const doneAt = textOrNull(row.done_at);

    if (name === undefined || doneAt === undefined) return null;

    history.push({
      weekStart: row.week_start,
      questId: row.quest_id,
      name,
      goal: row.goal,
      progress: row.progress,
      doneAt,
      minted: row.minted,
    });
  }

  return {
    weekStart: value.week_start,
    moneySupply: value.money_supply,
    weeklyCap: value.weekly_cap,
    minted7d: value.minted_7d,
    current,
    history,
  };
}

/** Validates the JSON of `panel_my_quests`; `null` for any other shape. */
export function parseMyQuests(value: unknown): MyQuests | null {
  if (!isObject(value) || typeof value.enabled !== "boolean" || !Array.isArray(value.items)) return null;

  const items: MyQuest[] = [];

  for (const row of value.items) {
    if (
      !isObject(row) ||
      typeof row.quest_id !== "string" ||
      (row.period !== "daily" && row.period !== "weekly") ||
      !isCount(row.goal) ||
      !isCount(row.progress) ||
      !isCount(row.xp) ||
      !isCount(row.coins)
    )
      return null;

    const name = textOrNull(row.name);
    const description = textOrNull(row.description);
    const doneAt = textOrNull(row.done_at);

    if (name === undefined || description === undefined || doneAt === undefined) return null;

    items.push({
      questId: row.quest_id,
      period: row.period,
      name,
      description,
      goal: row.goal,
      progress: row.progress,
      doneAt,
      xp: row.xp,
      coins: row.coins,
    });
  }

  let community: MyQuests["community"] = null;

  if (value.community !== null && value.community !== undefined) {
    const c = value.community;

    if (!isObject(c) || typeof c.quest_id !== "string" || !isCount(c.goal) || !isCount(c.progress) || !isCount(c.mine)) return null;

    const name = textOrNull(c.name);
    const description = textOrNull(c.description);
    const doneAt = textOrNull(c.done_at);

    if (name === undefined || description === undefined || doneAt === undefined) return null;

    community = { questId: c.quest_id, name, description, goal: c.goal, progress: c.progress, doneAt, mine: c.mine };
  }

  return { enabled: value.enabled, items, community };
}
