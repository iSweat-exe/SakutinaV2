/** Shape returned by `panel_phaethon_trust`, and its validation (no I/O). */

export const PROFILES = ["newcomer", "ghost", "chameleon", "voice", "talker", "social", "regular", "lurker"] as const;
export type Profile = (typeof PROFILES)[number];

/** Factor ids the bot writes (see `TRUST_FACTORS` in the bot). Unknown ones are dropped, not guessed at. */
export const TRUST_FACTORS = [
  "account-new",
  "account-young",
  "account-old",
  "member-new",
  "member-veteran",
  "active",
  "some-activity",
  "silent",
  "recent",
  "dormant",
  "identity-churn",
  "identity-unstable",
  "rejoins",
  "no-avatar",
] as const;
export type TrustFactorId = (typeof TRUST_FACTORS)[number];

export type TrustMember = Readonly<{
  memberId: string;
  name: string | null;
  avatar: string | null;
  /** 0 to 100; low means unreliable. */
  score: number;
  profile: Profile;
  factors: ReadonlyArray<Readonly<{ id: TrustFactorId; points: number }>>;
  joinedAt: string | null;
  lastActiveAt: string | null;
}>;

export type PhaethonTrust = Readonly<{
  generatedAt: string;
  /** Members shown have a score strictly below this. */
  below: number;
  /** How many present members are below it (the list may be shorter). */
  total: number;
  members: ReadonlyArray<TrustMember>;
}>;

const isProfile = (value: unknown): value is Profile => (PROFILES as readonly unknown[]).includes(value);
const isFactor = (value: unknown): value is TrustFactorId => (TRUST_FACTORS as readonly unknown[]).includes(value);
const text = (value: unknown): string | null => (typeof value === "string" ? value : null);

function parseMember(value: unknown): TrustMember | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const v = value as Record<string, unknown>;

  if (typeof v.member_id !== "string" || typeof v.score !== "number" || !isProfile(v.profile) || !Array.isArray(v.factors)) {
    return null;
  }

  const factors = v.factors.flatMap((factor): Array<{ id: TrustFactorId; points: number }> => {
    const f = typeof factor === "object" && factor !== null ? (factor as Record<string, unknown>) : {};

    return isFactor(f.id) && typeof f.points === "number" ? [{ id: f.id, points: f.points }] : [];
  });

  return {
    memberId: v.member_id,
    name: text(v.name),
    avatar: text(v.avatar),
    score: v.score,
    profile: v.profile,
    factors,
    joinedAt: text(v.joined_at),
    lastActiveAt: text(v.last_active_at),
  };
}

/** Refuses (null) anything that does not have the expected shape. */
export function parsePhaethonTrust(value: unknown): PhaethonTrust | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const v = value as Record<string, unknown>;

  if (typeof v.generated_at !== "string" || typeof v.below !== "number" || typeof v.total !== "number" || !Array.isArray(v.members)) {
    return null;
  }

  const members = v.members.map(parseMember);

  if (members.some((member) => member === null)) {
    return null;
  }

  return { generatedAt: v.generated_at, below: v.below, total: v.total, members: members as TrustMember[] };
}

export type HistoryEvent = Readonly<{ kind: string; oldValue: string | null; newValue: string | null; at: string }>;
export type HistoryAvatar = Readonly<{ hash: string; at: string; image: string }>;
export type MemberHistory = Readonly<{ identity: ReadonlyArray<HistoryEvent>; avatars: ReadonlyArray<HistoryAvatar> }>;

/** Shape returned by `panel_phaethon_member_history`. Refuses (null) anything unexpected. */
export function parseMemberHistory(value: unknown): MemberHistory | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const v = value as Record<string, unknown>;

  if (!Array.isArray(v.identity) || !Array.isArray(v.avatars)) {
    return null;
  }

  const identity: HistoryEvent[] = [];
  const avatars: HistoryAvatar[] = [];

  for (const item of v.identity) {
    const e = typeof item === "object" && item !== null ? (item as Record<string, unknown>) : {};

    if (typeof e.kind !== "string" || typeof e.at !== "string") return null;
    identity.push({ kind: e.kind, oldValue: text(e.old), newValue: text(e.new), at: e.at });
  }

  for (const item of v.avatars) {
    const a = typeof item === "object" && item !== null ? (item as Record<string, unknown>) : {};

    if (typeof a.hash !== "string" || typeof a.at !== "string" || typeof a.image !== "string") return null;
    avatars.push({ hash: a.hash, at: a.at, image: a.image });
  }

  return { identity, avatars };
}
