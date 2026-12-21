/** Shape returned by `panel_phaethon_trust`, and its validation (no I/O). */

export const PROFILES = [
  "newcomer",
  "ghost",
  "chameleon",
  "voice",
  "talker",
  "social",
  "regular",
  "lurker",
  "pillar",
  "night-owl",
  "reactor",
  "sharer",
  "sprinter",
] as const;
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

/** Measured traits, 0 to 1 (see `behavior-profile.ts` in the bot). */
export const TRAITS = [
  "activity",
  "voice",
  "social",
  "regularity",
  "night",
  "stability",
  "reaction",
  "media",
  "verbosity",
  "burst",
] as const;
export type Trait = (typeof TRAITS)[number];

export type TrustMember = Readonly<{
  memberId: string;
  name: string | null;
  avatar: string | null;
  /** 0 to 100; low means unreliable. */
  score: number;
  profile: Profile;
  /** A second profile, when it is almost as marked as the first. */
  secondary: Profile | null;
  /** 0 to 100: how much to trust the profile (amount of data, gap with the runner-up). */
  confidence: number;
  traits: Readonly<Record<Trait, number>>;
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

  const rawTraits = typeof v.traits === "object" && v.traits !== null ? (v.traits as Record<string, unknown>) : {};
  const traits = Object.fromEntries(
    TRAITS.map((trait) => [trait, typeof rawTraits[trait] === "number" ? Math.min(1, Math.max(0, rawTraits[trait])) : 0]),
  ) as Record<Trait, number>;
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
    secondary: isProfile(v.secondary) ? v.secondary : null,
    confidence: typeof v.confidence === "number" ? v.confidence : 0,
    traits,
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

export type ProfileMix = Readonly<{
  generatedAt: string;
  counts: ReadonlyArray<Readonly<{ profile: Profile; count: number }>>;
  /** The members whose profile is the surest, at most six per profile. */
  members: ReadonlyArray<TrustMember>;
}>;

/** Shape returned by `panel_phaethon_profiles`. Refuses (null) anything unexpected. */
export function parseProfileMix(value: unknown): ProfileMix | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const v = value as Record<string, unknown>;

  if (typeof v.generated_at !== "string" || !Array.isArray(v.counts) || !Array.isArray(v.members)) {
    return null;
  }

  const counts: Array<{ profile: Profile; count: number }> = [];

  for (const item of v.counts) {
    const c = typeof item === "object" && item !== null ? (item as Record<string, unknown>) : {};

    if (!isProfile(c.profile) || typeof c.count !== "number") return null;
    counts.push({ profile: c.profile, count: c.count });
  }

  const members = v.members.map(parseMember);

  if (members.some((member) => member === null)) {
    return null;
  }

  return { generatedAt: v.generated_at, counts, members: members as TrustMember[] };
}
