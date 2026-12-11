/** Shapes returned by the `panel_social*` functions, and their validation (no I/O). */

/** The `/interact` actions, in the order the bot and the database list them (`social_actions()`). */
export const SOCIAL_ACTIONS = [
  "hug",
  "cuddle",
  "sleep",
  "confused",
  "blush",
  "think",
  "highfive",
  "bite",
  "shocked",
  "bleh",
  "bored",
  "nya",
  "pat",
  "angry",
  "kiss",
  "handshake",
  "cry",
  "lappillow",
  "blowkiss",
  "waifu",
  "laugh",
  "thumbsup",
  "shake",
  "yawn",
] as const;

export type SocialActionName = (typeof SOCIAL_ACTIONS)[number];

/** The limits the database enforces; the forms use the same ones. */
export const SOCIAL_LIMITS = { gifsPerAction: 10, urlMax: 300 } as const;

export type SocialSettings = Readonly<{ enabled: boolean; marriageEnabled: boolean; customGifsOnly: boolean }>;

export type SocialGif = Readonly<{ id: string; url: string; createdAt: string }>;

export type SocialAction = Readonly<{
  action: SocialActionName;
  /** `false` when an administrator closed it: members get a private refusal. */
  enabled: boolean;
  /** Times members of this server received it. */
  received: number;
  gifs: readonly SocialGif[];
}>;

export type Social = Readonly<{
  generatedAt: string;
  settings: SocialSettings;
  totals: Readonly<{ interactions: number; members: number }>;
  actions: readonly SocialAction[];
}>;

export type SocialMemberHit = Readonly<{
  memberId: string;
  name: string | null;
  avatar: string | null;
  total: number;
  /** Times they received each action (only the ones they received). */
  counts: Readonly<Record<string, number>>;
}>;

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const isString = (value: unknown): value is string => typeof value === "string";
const isAction = (value: unknown): value is SocialActionName => SOCIAL_ACTIONS.includes(value as SocialActionName);
const orNull = (value: unknown): string | null | undefined =>
  value === null || value === undefined ? null : isString(value) ? value : undefined;

function parseList<T>(value: unknown, parse: (item: unknown) => T | null): T[] | null {
  if (!Array.isArray(value)) return null;

  const items: T[] = [];

  for (const entry of value) {
    const parsed = parse(entry);

    if (parsed === null) return null;

    items.push(parsed);
  }

  return items;
}

function parseGif(value: unknown): SocialGif | null {
  return isObject(value) && isString(value.id) && isString(value.url) && isString(value.created_at)
    ? { id: value.id, url: value.url, createdAt: value.created_at }
    : null;
}

function parseAction(value: unknown): SocialAction | null {
  if (!isObject(value) || !isAction(value.action) || typeof value.enabled !== "boolean" || !isCount(value.received)) return null;

  const gifs = parseList(value.gifs, parseGif);

  return gifs ? { action: value.action, enabled: value.enabled, received: value.received, gifs } : null;
}

/** Validates the JSON of `panel_social` and of every function that returns it; `null` for any other shape. */
export function parseSocial(value: unknown): Social | null {
  if (!isObject(value) || !isString(value.generated_at) || !isObject(value.settings) || !isObject(value.totals)) return null;

  const s = value.settings;
  const t = value.totals;
  const actions = parseList(value.actions, parseAction);

  if (
    !actions ||
    actions.length !== SOCIAL_ACTIONS.length ||
    typeof s.enabled !== "boolean" ||
    typeof s.marriage_enabled !== "boolean" ||
    typeof s.custom_gifs_only !== "boolean" ||
    !isCount(t.interactions) ||
    !isCount(t.members)
  ) {
    return null;
  }

  return {
    generatedAt: value.generated_at,
    settings: { enabled: s.enabled, marriageEnabled: s.marriage_enabled, customGifsOnly: s.custom_gifs_only },
    totals: { interactions: t.interactions, members: t.members },
    actions,
  };
}

function parseMember(value: unknown): SocialMemberHit | null {
  if (!isObject(value) || !isString(value.member_id) || !isCount(value.total) || !isObject(value.counts)) return null;

  const name = orNull(value.name);
  const avatar = orNull(value.avatar);
  const counts: Record<string, number> = {};

  for (const [action, count] of Object.entries(value.counts)) {
    if (!isAction(action) || !isCount(count)) return null;

    counts[action] = count;
  }

  return name === undefined || avatar === undefined ? null : { memberId: value.member_id, name, avatar, total: value.total, counts };
}

export const parseSocialMembers = (value: unknown): SocialMemberHit[] | null => parseList(value, parseMember);

/** Why a GIF address would be refused, in words for the administrator; `null` when it is fine. Same rules as the database. */
export function gifProblem(url: string): string | null {
  const trimmed = url.trim();

  if (!/^https:\/\/\S+$/.test(trimmed)) return "A GIF is an https:// address with no space.";
  if (trimmed.length > SOCIAL_LIMITS.urlMax) return `A GIF address is ${SOCIAL_LIMITS.urlMax} characters at most.`;

  return null;
}
